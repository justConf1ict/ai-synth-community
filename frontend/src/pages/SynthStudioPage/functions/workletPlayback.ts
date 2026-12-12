import type { CompiledDspGraph } from "@/objects/synth";
import kernel from "./modulation-dsp.mjs?raw";
import processor from "./modulation-processor.js?raw";

type WorkletCommand =
  | { type: "settings"; graph: CompiledDspGraph }
  | { type: "noteOn"; id: string; midi: number; velocity: number }
  | { type: "noteOff"; id: string; fadeSeconds?: number }
  | { type: "allOff" };

const maxHeld = 8;

/** Transport only: audio work stays on the audio thread; graph data comes from the existing v5 contract. */
export class WorkletPlayback {
  private graph: CompiledDspGraph | null = null;
  private node: AudioWorkletNode | null = null;
  private loading = false;
  private closed = false;
  private failed = false;
  private readonly held = new Map<string, { midi: number; velocity: number }>();

  constructor(
    private readonly context: AudioContext,
    private readonly destination: AudioNode,
    private readonly onFailure: () => void,
  ) {}

  update(graph: CompiledDspGraph) {
    this.graph = graph;
    this.send({ type: "settings", graph });
  }

  activeNotes() {
    return [...this.held].map(([id, note]) => [id, note.midi, note.velocity] as const);
  }

  noteOn(id: string, midi: number, velocity: number) {
    if (this.closed || this.failed || !this.graph || !this.context.audioWorklet) return false;
    this.noteOff(id, 0.02);
    if (this.held.size >= maxHeld) {
      const oldest = this.held.keys().next().value;
      if (oldest !== undefined) this.noteOff(oldest, 0.03);
    }
    this.held.set(id, { midi, velocity });
    if (this.node) this.send({ type: "noteOn", id, midi, velocity });
    else this.start();
    return true;
  }

  noteOff(id: string, fadeSeconds?: number) {
    if (this.held.delete(id)) this.send({ type: "noteOff", id, fadeSeconds });
  }

  allOff() {
    this.held.clear();
    this.send({ type: "allOff" });
  }

  dispose() {
    this.closed = true;
    this.allOff();
    this.node?.disconnect();
    this.node = null;
  }

  private send(command: WorkletCommand) {
    this.node?.port.postMessage(command);
  }

  private fail() {
    if (this.closed || this.failed) return;
    this.failed = true;
    this.held.clear();
    this.node?.disconnect();
    this.node = null;
    this.onFailure();
  }

  private start() {
    if (this.loading || this.closed || this.failed) return;
    this.loading = true;
    const module = URL.createObjectURL(new Blob([kernel, "\n", processor], { type: "text/javascript" }));
    void this.context.audioWorklet.addModule(module).then(() => {
      if (this.closed || !this.graph) return;
      this.node = new AudioWorkletNode(this.context, "ai-synth-modulation-v1", {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
      });
      this.node.onprocessorerror = () => this.fail();
      this.node.connect(this.destination);
      this.send({ type: "settings", graph: this.graph });
      for (const [id, note] of this.held) this.send({ type: "noteOn", id, ...note });
    }).catch(() => this.fail()).finally(() => {
      this.loading = false;
      URL.revokeObjectURL(module);
    });
  }
}
