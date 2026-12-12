import type { Adsr, CompiledDspGraph, OscSlot, SynthPatch, Wavetable, WavetableSource } from "@/objects/synth";
import { bassFormula, localTableFor, sourceKey } from "./tables";

/** Local starter sounds. They run entirely in the browser so the studio is playable without the backend. */
export interface StarterPatch {
  id: string;
  name: string;
  description: string;
  patch: SynthPatch;
}

const defaultEnvelope: Adsr = { attackSeconds: 0.01, holdSeconds: 0, decaySeconds: 0.14, sustain: 0.5, releaseSeconds: 0.18 };

/** Same defaults as SynthPatch.default on the backend; only the given fields differ. */
function patch(fields: Pick<SynthPatch, "oscA" | "oscB"> & Partial<SynthPatch>): SynthPatch {
  return {
    filter: { cutoffHz: 1200, resonance: 0 },
    ampEnvelope: defaultEnvelope,
    modEnvelopes: {},
    lfos: [{ slot: 1, rateHz: 0.5, shape: "sine", mode: "loop" }],
    routes: [],
    ...fields,
  };
}

export const starterPatches: readonly StarterPatch[] = [
  {
    id: "upright",
    name: "Upright",
    description: "VS Upright No. 1 with a soft synth layer. Strike near the front of a key or hold Shift for a brighter note.",
    patch: patch({
      oscA: { wavetable: { version: 1, formula: "sin(x)+0.15*w*sin(2*x)+0.08*w*sin(3*x)" }, wtPos: 0.42, level: 0.44, pan: -0.12, pitch: 0 },
      oscB: { wavetable: "basic", wtPos: 0, level: 0.08, pan: 0.18, pitch: 12 },
      filter: { cutoffHz: 2500, resonance: 0 },
      ampEnvelope: { attackSeconds: 0.065, holdSeconds: 0, decaySeconds: 1.1, sustain: 0.09, releaseSeconds: 0.42 },
    }),
  },
  {
    id: "fold-bass",
    name: "Fold Bass",
    description: "Phase-folded formula bass on Osc A.",
    patch: patch({
      oscA: { wavetable: { version: 1, formula: bassFormula }, wtPos: 0.5, level: 0.6, pan: 0, pitch: 0 },
      oscB: { wavetable: "reed", wtPos: 0, level: 0, pan: 0, pitch: 0 },
      filter: { cutoffHz: 1800, resonance: 0.1 },
      ampEnvelope: { attackSeconds: 0.005, holdSeconds: 0, decaySeconds: 0.35, sustain: 0.6, releaseSeconds: 0.22 },
    }),
  },
  {
    id: "glass-pad",
    name: "Glass Pad",
    description: "Formula sweep on Osc A with Basic an octave up on Osc B.",
    patch: patch({
      oscA: { wavetable: { version: 1, formula: "sin(x)*cos(6*w*sin(x))" }, wtPos: 0.3, level: 0.5, pan: -0.2, pitch: 0 },
      oscB: { wavetable: "basic", wtPos: 1, level: 0.25, pan: 0.2, pitch: 12 },
      filter: { cutoffHz: 3200, resonance: 0.15 },
      ampEnvelope: { attackSeconds: 0.25, holdSeconds: 0, decaySeconds: 0.6, sustain: 0.7, releaseSeconds: 1.2 },
    }),
  },
  {
    id: "motion-bass",
    name: "Motion Bass",
    description: "Osc B phase-modulates Osc A while LFO 1 sweeps the low-pass filter.",
    patch: patch({
      oscA: { wavetable: "basic", wtPos: 0.62, level: 0.65, pan: 0, pitch: 0 },
      oscB: { wavetable: "reed", wtPos: 0.4, level: 0, pan: 0, pitch: 12 },
      filter: { cutoffHz: 1000, resonance: 0.18 },
      lfos: [{ slot: 1, rateHz: 0.7, shape: "sine", mode: "loop" }],
      routes: [
        { source: "oscB", target: "phaseFmA", depth: 0.24 },
        { source: "lfo1", target: "cutoff", depth: 0.62 },
      ],
    }),
  },
  {
    id: "init",
    name: "Init",
    description: "The backend default: Basic on Osc A, a silent Reed on Osc B.",
    patch: patch({
      oscA: { wavetable: "basic", wtPos: 0, level: 0.5, pan: 0, pitch: 0 },
      oscB: { wavetable: "reed", wtPos: 0, level: 0, pan: 0, pitch: 0 },
    }),
  },
];

/** Builds the graph shape the backend compiler returns, using locally resolved tables. */
export function compileLocal(source: SynthPatch): CompiledDspGraph {
  const sources: WavetableSource[] = [];
  for (const table of [source.oscA.wavetable, source.oscB.wavetable]) {
    if (!sources.some(known => sourceKey(known) === sourceKey(table))) sources.push(table);
  }
  const wavetables = sources.map(table => localTableFor(table)).filter((table): table is Wavetable => table !== null);
  const order: OscSlot[] = source.routes.some(route => route.source === "oscB") ? ["B", "A"] : ["A", "B"];
  return {
    schemaVersion: 5,
    oscA: source.oscA,
    oscB: source.oscB,
    oscillatorOrder: order,
    wavetables,
    lfos: source.lfos,
    cutoffHz: source.filter.cutoffHz,
    resonance: source.filter.resonance,
    routes: source.routes,
    amplitudeEnvelope: source.ampEnvelope,
    modEnvelopes: source.modEnvelopes,
    fmDepthRadiansAtFullScale: 2 * Math.PI,
    cutoffDepthOctavesAtFullScale: 4,
  };
}
