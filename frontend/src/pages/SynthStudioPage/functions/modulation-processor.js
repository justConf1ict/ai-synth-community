/* Appended to modulation-dsp.mjs in the worklet module. */
class SynthModulationProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.engine = null
    this.port.onmessage = ({ data }) => {
      switch (data.type) {
        case 'settings':
          if (this.engine) this.engine.update(data.graph)
          else this.engine = createRenderer(data.graph, sampleRate)
          break
        case 'noteOn': this.engine?.noteOn(data.id, data.midi, data.velocity); break
        case 'noteOff': this.engine?.noteOff(data.id, data.fadeSeconds); break
        case 'allOff': this.engine?.allOff(); break
      }
    }
  }

  process(_inputs, outputs) {
    const [left, right] = outputs[0]
    if (this.engine && left && right) this.engine.render(left, right)
    return true
  }
}
registerProcessor('ai-synth-modulation-v1', SynthModulationProcessor)
