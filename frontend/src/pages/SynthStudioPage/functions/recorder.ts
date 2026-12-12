import processor from "./capture-processor.js?raw";
import { wavBlob } from "./wav";

export class Recorder {
  private node: AudioWorkletNode | null = null;
  private chunks: Int16Array[] = [];
  private closed = false;

  constructor(private readonly context: AudioContext, private readonly input: AudioNode) {}

  async start(onFinish: (blob: Blob | null) => void) {
    if (!this.node) {
      const url = URL.createObjectURL(new Blob([processor], { type: "text/javascript" }));
      try {
        await this.context.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      if (this.closed) return;
      this.node = new AudioWorkletNode(this.context, "forma-capture", { numberOfInputs: 1, numberOfOutputs: 0 });
      this.input.connect(this.node);
    }
    this.chunks = [];
    this.node.port.onmessage = ({ data }) => {
      if (this.closed) return;
      if (data === "done") {
        const blocks = this.chunks;
        this.chunks = [];
        onFinish(blocks.length ? wavBlob(blocks, this.context.sampleRate) : null);
      } else if (data instanceof Int16Array) this.chunks.push(data);
    };
    this.node.onprocessorerror = () => {
      this.dispose();
      onFinish(null);
    };
    this.node.port.postMessage("start");
  }

  stop() {
    this.node?.port.postMessage("stop");
  }

  dispose() {
    this.closed = true;
    if (this.node) {
      this.input.disconnect(this.node);
      this.node.port.close();
    }
    this.chunks = [];
    this.node = null;
  }
}
