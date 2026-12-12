import type { CompiledDspGraph, Oscillator, OscSlot, Wavetable, WavetableSource } from "@/objects/synth";
import type { OscVoice, VoiceSettings } from "./audio";
import { harmonicsAt, localTableFor, sourceKey, tableFor } from "./tables";

/**
 * The table for a source: the one compiled into the graph when present (the server's exact bake), otherwise
 * the browser's own resolution (built-in mirror or the offline formula sampler).
 */
export function tableForSource(graph: Pick<CompiledDspGraph, "wavetables">, source: WavetableSource): Wavetable | null {
  return tableFor(graph.wavetables, source) ?? localTableFor(source);
}

function voiceFor(graph: CompiledDspGraph, slot: OscSlot, osc: Oscillator): OscVoice | null {
  const table = tableForSource(graph, osc.wavetable);
  if (!table) return null;
  const position = Math.round(Math.min(Math.max(Number.isFinite(osc.wtPos) ? osc.wtPos : 0, 0), 1) * 1000) / 1000;
  return {
    slot,
    key: `${sourceKey(osc.wavetable)}@${position}`,
    harmonics: harmonicsAt(table, position),
    level: osc.level,
    pan: osc.pan,
    pitch: osc.pitch,
  };
}

/** Resolves the existing graph for static and modulated audition, including local edits. */
export function voiceSettingsFor(graph: CompiledDspGraph): VoiceSettings {
  const oscs = [voiceFor(graph, "A", graph.oscA), voiceFor(graph, "B", graph.oscB)].filter(
    (voice): voice is OscVoice => voice !== null,
  );
  const wavetables: Wavetable[] = [];
  for (const oscillator of [graph.oscA, graph.oscB]) {
    const table = tableForSource(graph, oscillator.wavetable);
    if (table && !tableFor(wavetables, table.id)) wavetables.push(table);
  }
  return { oscs, graph: { ...graph, wavetables }, cutoffHz: graph.cutoffHz, resonance: graph.resonance, envelope: graph.amplitudeEnvelope };
}
