import type { BuiltinWavetable, CompiledDspGraph, Oscillator, OscSlot, PatchOp, SynthDiagnostic } from "@/objects/synth";
import { compileFormula, formulaErrorFromMessage, formulaLimits, type FormulaError } from "./formula";
import { sourceKey } from "./tables";

export const oscSlots: readonly OscSlot[] = ["A", "B"];

/** Working copy of one oscillator. `osc.wavetable` always holds a valid source: the last valid waveform. */
export interface OscEdit {
  osc: Oscillator;
  /** Formula text being edited; may be invalid. */
  draft: string;
  /** Most recent valid formula for this oscillator, kept when switching to a built-in table. */
  lastFormula: string | null;
}

export type EditorState = Record<OscSlot, OscEdit>;
export type OscPair = Pick<CompiledDspGraph, "oscA" | "oscB">;

export function oscOf(pair: OscPair, slot: OscSlot): Oscillator {
  return slot === "A" ? pair.oscA : pair.oscB;
}

export function appliedFormula(edit: OscEdit): string | null {
  return typeof edit.osc.wavetable === "string" ? null : edit.osc.wavetable.formula;
}

function editFor(osc: Oscillator): OscEdit {
  const formula = typeof osc.wavetable === "string" ? null : osc.wavetable.formula;
  return { osc, draft: formula ?? "", lastFormula: formula };
}

export function editorFromGraph(pair: OscPair): EditorState {
  return { A: editFor(pair.oscA), B: editFor(pair.oscB) };
}

/** Adopts a newly saved graph while keeping the text the user is still editing. */
export function rebaseEditor(state: EditorState, pair: OscPair): EditorState {
  const next = editorFromGraph(pair);
  return {
    A: { ...next.A, draft: state.A.draft, lastFormula: next.A.lastFormula ?? state.A.lastFormula },
    B: { ...next.B, draft: state.B.draft, lastFormula: next.B.lastFormula ?? state.B.lastFormula },
  };
}

export type DraftStatus =
  | { kind: "empty" }
  | { kind: "applied" }
  | { kind: "valid" }
  | { kind: "invalid"; error: FormulaError };

export function draftStatus(edit: OscEdit): DraftStatus {
  if (edit.draft.trim() === "") return { kind: "empty" };
  if (edit.draft === appliedFormula(edit)) return { kind: "applied" };
  const result = compileFormula(edit.draft);
  return result.ok ? { kind: "valid" } : { kind: "invalid", error: result.error };
}

function update(state: EditorState, slot: OscSlot, change: (edit: OscEdit) => OscEdit): EditorState {
  return slot === "A" ? { ...state, A: change(state.A) } : { ...state, B: change(state.B) };
}

export function setDraft(state: EditorState, slot: OscSlot, draft: string): EditorState {
  return update(state, slot, edit => ({ ...edit, draft }));
}

/**
 * Applies the draft of one oscillator. An invalid draft returns the state unchanged together with the
 * diagnostic, so the previous valid waveform keeps playing and the other oscillator is never touched.
 */
export function applyDraft(state: EditorState, slot: OscSlot): { state: EditorState; error: FormulaError | null } {
  const formula = state[slot].draft;
  const result = compileFormula(formula);
  if (!result.ok) return { state, error: result.error };
  return {
    state: update(state, slot, edit => ({
      ...edit,
      lastFormula: formula,
      osc: { ...edit.osc, wavetable: { version: formulaLimits.version, formula } },
    })),
    error: null,
  };
}

export function revertDraft(state: EditorState, slot: OscSlot): EditorState {
  return update(state, slot, edit => ({ ...edit, draft: appliedFormula(edit) ?? edit.lastFormula ?? "" }));
}

export function setBuiltin(state: EditorState, slot: OscSlot, id: BuiltinWavetable): EditorState {
  return update(state, slot, edit => ({ ...edit, osc: { ...edit.osc, wavetable: id } }));
}

/** Switches back from a built-in table to the last valid formula of this oscillator. */
export function restoreFormula(state: EditorState, slot: OscSlot): EditorState {
  return update(state, slot, edit => {
    const formula = edit.lastFormula;
    if (formula === null) return edit;
    return { ...edit, draft: formula, osc: { ...edit.osc, wavetable: { version: formulaLimits.version, formula } } };
  });
}

export function setWtPos(state: EditorState, slot: OscSlot, value: number): EditorState {
  const clamped = Number.isFinite(value) ? Math.min(Math.max(value, 0), 1) : 0;
  const wtPos = Math.round(clamped * 1000) / 1000;
  return update(state, slot, edit => ({ ...edit, osc: { ...edit.osc, wtPos } }));
}

/** Operations that turn the saved graph into the working copy, in the backend PatchOp vocabulary. */
export function pendingOps(state: EditorState, saved: OscPair): PatchOp[] {
  const ops: PatchOp[] = [];
  for (const slot of oscSlots) {
    const before = oscOf(saved, slot);
    const { osc } = state[slot];
    if (sourceKey(osc.wavetable) !== sourceKey(before.wavetable)) {
      const source = osc.wavetable;
      ops.push(typeof source === "string"
        ? { op: "setWavetable", osc: slot, value: source }
        : { op: "setWavetableFormula", osc: slot, formula: source.formula });
    }
    if (Math.abs(osc.wtPos - before.wtPos) > 1e-9) ops.push({ op: "setWtPos", osc: slot, value: osc.wtPos });
  }
  return ops;
}

/** Maps server rejections of submitted formulas back to the oscillator whose field failed. */
export function formulaErrorsFromDiagnostics(
  diagnostics: readonly SynthDiagnostic[], ops: readonly PatchOp[],
): Partial<Record<OscSlot, FormulaError>> {
  const errors: Partial<Record<OscSlot, FormulaError>> = {};
  for (const diagnostic of diagnostics) {
    if (diagnostic.code !== "InvalidField" || diagnostic.field !== "formula" || diagnostic.opIndex === null) continue;
    const op = ops[diagnostic.opIndex];
    if (op && op.op === "setWavetableFormula") errors[op.osc] = formulaErrorFromMessage(diagnostic.expected);
  }
  return errors;
}
