import type { Adsr, CompiledDspGraph, EnvelopeSlot, PatchOp, SynthPatch } from "@/objects/synth";
import { oscSlots } from "./editor";
import { sourceKey } from "./tables";

/** The patch a compiled graph was built from (the inverse of the backend compiler's field mapping). */
export function patchFromGraph(graph: CompiledDspGraph): SynthPatch {
  return {
    oscA: graph.oscA,
    oscB: graph.oscB,
    filter: { cutoffHz: graph.cutoffHz, resonance: graph.resonance },
    ampEnvelope: graph.amplitudeEnvelope,
    modEnvelopes: graph.modEnvelopes,
    lfos: graph.lfos,
    routes: graph.routes,
  };
}

const differs = (a: number, b: number) => Math.abs(a - b) > 1e-9;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const envelopeStages = [
  ["attackSeconds", "setAttack"],
  ["holdSeconds", "setHold"],
  ["decaySeconds", "setDecay"],
  ["sustain", "setSustain"],
  ["releaseSeconds", "setRelease"],
] as const;

const oscFields = [
  ["wtPos", "setWtPos"],
  ["level", "setLevel"],
  ["pan", "setPan"],
  ["pitch", "setPitch"],
] as const;

function envelopeOps(envelope: EnvelopeSlot, from: Adsr | null, to: Adsr): PatchOp[] {
  const ops: PatchOp[] = [];
  for (const [field, op] of envelopeStages) {
    if (!from || differs(from[field], to[field])) ops.push({ op, envelope, value: to[field] });
  }
  return ops;
}

/**
 * Operations, in the backend PatchOp vocabulary, that turn `base` into `target`. Routes are cleared before
 * LFOs or envelopes they may use are removed, and reconnected after new ones are added.
 */
export function patchOpsBetween(base: SynthPatch, target: SynthPatch): PatchOp[] {
  const ops: PatchOp[] = [];

  for (const slot of oscSlots) {
    const from = slot === "A" ? base.oscA : base.oscB;
    const to = slot === "A" ? target.oscA : target.oscB;
    const tableChanged = sourceKey(from.wavetable) !== sourceKey(to.wavetable);
    if (tableChanged) {
      const source = to.wavetable;
      ops.push(typeof source === "string"
        ? { op: "setWavetable", osc: slot, value: source }
        : { op: "setWavetableFormula", osc: slot, formula: source.formula });
    }
    for (const [field, op] of oscFields) {
      if (differs(from[field], to[field]) || (tableChanged && field === "wtPos")) ops.push({ op, osc: slot, value: to[field] });
    }
  }

  if (differs(base.filter.cutoffHz, target.filter.cutoffHz)) ops.push({ op: "setCutoffHz", value: target.filter.cutoffHz });
  if (differs(base.filter.resonance, target.filter.resonance)) ops.push({ op: "setResonance", value: target.filter.resonance });
  ops.push(...envelopeOps(1, base.ampEnvelope, target.ampEnvelope));

  const routesChanged = !same(base.routes, target.routes);
  if (routesChanged && base.routes.length > 0) ops.push({ op: "clearRoutes" });

  for (const slot of [2, 3, 4] as const) {
    const key = `env${slot}` as const;
    const from = base.modEnvelopes[key];
    const to = target.modEnvelopes[key];
    if (from && !to) ops.push({ op: "removeEnvelope", envelope: slot });
    else if (!from && to) ops.push({ op: "addEnvelope", envelope: slot }, ...envelopeOps(slot, null, to));
    else if (from && to) ops.push(...envelopeOps(slot, from, to));
  }

  for (const lfo of base.lfos) {
    if (!target.lfos.some(other => other.slot === lfo.slot)) ops.push({ op: "removeLfo", lfo: lfo.slot });
  }
  for (const lfo of target.lfos) {
    const before = base.lfos.find(other => other.slot === lfo.slot);
    if (!before) ops.push({ op: "addLfo", lfo: lfo.slot });
    if (!before || differs(before.rateHz, lfo.rateHz)) ops.push({ op: "setLfoHz", lfo: lfo.slot, value: lfo.rateHz });
    if (!before || !same(before.shape, lfo.shape)) ops.push({ op: "setLfoShape", lfo: lfo.slot, value: lfo.shape });
    if (!before || before.mode !== lfo.mode) ops.push({ op: "setLfoMode", lfo: lfo.slot, value: lfo.mode });
  }

  if (routesChanged) {
    for (const route of target.routes) {
      const connect: PatchOp = { ...route, op: "connect" };
      ops.push(connect);
    }
  }
  return ops;
}
