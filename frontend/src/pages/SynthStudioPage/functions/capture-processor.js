// Tap the final stereo mix. Transfer complete PCM blocks to keep messaging off the hot path.
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.recording = false
    this.block = new Int16Array(8192)
    this.used = 0
    this.frames = 0
    this.port.onmessage = ({ data }) => {
      if (data === 'start') {
        this.frames = 0
        this.used = 0
        this.recording = true
      } else if (data === 'stop') this.finish()
    }
  }

  flush() {
    if (!this.used) return
    const pcm = this.used === this.block.length ? this.block : this.block.slice(0, this.used)
    this.port.postMessage(pcm, [pcm.buffer])
    this.block = new Int16Array(8192)
    this.used = 0
  }

  finish() {
    if (!this.recording) return
    this.recording = false
    this.flush()
    this.port.postMessage('done')
  }

  process(inputs) {
    const [left, right = left] = inputs[0]
    if (!this.recording || !left) return true
    for (let i = 0; i < left.length; i++) {
      this.block[this.used++] = Math.round(Math.max(-1, Math.min(1, left[i])) * 32767)
      this.block[this.used++] = Math.round(Math.max(-1, Math.min(1, right[i])) * 32767)
      if (this.used === this.block.length) this.flush()
      if (++this.frames >= 90 * sampleRate) {
        this.finish()
        break
      }
    }
    return true
  }
}
registerProcessor('forma-capture', CaptureProcessor)
