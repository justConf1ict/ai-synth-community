import { useRef, type KeyboardEvent } from "react";
import type { BuiltinWavetable, OscSlot } from "@/objects/synth";
import { formatPan } from "../functions/describe";
import { appliedFormula, draftStatus, oscSlots, type EditorState, type OscEdit } from "../functions/editor";
import { describeFormulaError, errorSpan, formulaLimits, type FormulaError } from "../functions/formula";
import { builtinNames } from "../functions/tables";
import { FormulaField } from "./FormulaField";

export type SourceChoice = "formula" | BuiltinWavetable;

interface Props {
  active: OscSlot;
  editor: EditorState;
  serverErrors: Partial<Record<OscSlot, FormulaError>>;
  onSelect(slot: OscSlot): void;
  onDraft(slot: OscSlot, draft: string): void;
  onApply(slot: OscSlot): void;
  onRevert(slot: OscSlot): void;
  onSource(slot: OscSlot, choice: SourceChoice): void;
}

export function OscillatorPanel({ active, editor, serverErrors, onSelect, onDraft, onApply, onRevert, onSource }: Props) {
  const tabs = useRef(new Map<OscSlot, HTMLButtonElement>());

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = oscSlots.indexOf(active);
    let next: OscSlot | null = null;
    if (event.key === "ArrowRight") next = oscSlots[(index + 1) % oscSlots.length];
    else if (event.key === "ArrowLeft") next = oscSlots[(index - 1 + oscSlots.length) % oscSlots.length];
    else if (event.key === "Home") next = oscSlots[0];
    else if (event.key === "End") next = oscSlots[oscSlots.length - 1];
    if (!next) return;
    event.preventDefault();
    onSelect(next);
    tabs.current.get(next)?.focus();
  };

  return (
    <div className="mt-7">
      <div role="tablist" aria-label="Oscillator" className="flex gap-12 border-b border-ink/20">
        {oscSlots.map(slot => (
          <button
            key={slot}
            ref={element => {
              if (element) tabs.current.set(slot, element);
              else tabs.current.delete(slot);
            }}
            type="button"
            role="tab"
            id={`osc-tab-${slot}`}
            aria-selected={slot === active}
            aria-controls={`osc-panel-${slot}`}
            tabIndex={slot === active ? 0 : -1}
            onClick={() => onSelect(slot)}
            onKeyDown={onTabKey}
            className={`-mb-px border-b-[3px] pb-2.5 text-[1.4rem] transition-colors ${
              slot === active ? "border-ink font-semibold" : "border-transparent text-ink/65 hover:text-ink"
            }`}
          >
            Osc {slot}
          </button>
        ))}
      </div>
      {oscSlots.map(slot => (
        <OscPanel
          key={slot}
          slot={slot}
          hidden={slot !== active}
          edit={editor[slot]}
          serverError={serverErrors[slot] ?? null}
          onDraft={draft => onDraft(slot, draft)}
          onApply={() => onApply(slot)}
          onRevert={() => onRevert(slot)}
          onSource={choice => onSource(slot, choice)}
        />
      ))}
    </div>
  );
}

interface PanelProps {
  slot: OscSlot;
  hidden: boolean;
  edit: OscEdit;
  serverError: FormulaError | null;
  onDraft(draft: string): void;
  onApply(): void;
  onRevert(): void;
  onSource(choice: SourceChoice): void;
}

function OscPanel({ slot, hidden, edit, serverError, onDraft, onApply, onRevert, onSource }: PanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const status = draftStatus(edit);
  const localError = status.kind === "invalid" ? status.error : null;
  const error = localError ?? serverError;
  const fieldId = `formula-${slot}`;
  const statusId = `formula-status-${slot}`;
  const { wavetable, level, pan, pitch } = edit.osc;
  const choice: SourceChoice = typeof wavetable === "string" ? wavetable : "formula";
  const applied = appliedFormula(edit);
  const revertTarget = applied ?? edit.lastFormula ?? "";
  const canRevert = revertTarget !== "" && edit.draft !== revertTarget;

  const showError = () => {
    const input = inputRef.current;
    if (!input || !error || error.offset === null) return;
    const span = errorSpan(edit.draft, error);
    input.focus();
    input.setSelectionRange(span?.start ?? error.offset, span?.end ?? error.offset);
  };

  const hint = (() => {
    switch (status.kind) {
      case "empty":
        return typeof wavetable === "string"
          ? `Osc ${slot} plays the built-in ${builtinNames[wavetable]} table. Type a formula to bake your own.`
          : `The draft is empty. Osc ${slot} keeps its last valid formula.`;
      case "applied":
        return "Applied. This is the table you hear.";
      case "valid":
        return `Valid. Press Apply or Enter to bake ${formulaLimits.frameCount} frames.`;
      default:
        return "";
    }
  })();

  return (
    <div role="tabpanel" id={`osc-panel-${slot}`} aria-labelledby={`osc-tab-${slot}`} hidden={hidden}>
      <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3 text-[0.95rem]">
        <label className="flex items-center gap-3">
          <span className="text-ink/70">Table</span>
          <select
            value={choice}
            onChange={event => onSource(event.currentTarget.value as SourceChoice)}
            className="table-select appearance-none border border-ink/40 bg-transparent bg-[length:0.7rem] bg-[position:right_0.6rem_center] bg-no-repeat py-1 pl-2 pr-8"
          >
            <option value="formula" disabled={edit.lastFormula === null}>Formula</option>
            <option value="basic">Basic (built-in)</option>
            <option value="reed">Reed (built-in)</option>
          </select>
        </label>
        <dl className="flex flex-wrap gap-x-6 gap-y-1">
          <div className="flex gap-2"><dt className="text-ink/60">Level</dt><dd className="tabular-nums">{level.toFixed(2)}</dd></div>
          <div className="flex gap-2"><dt className="text-ink/60">Pan</dt><dd className="tabular-nums">{formatPan(pan)}</dd></div>
          <div className="flex gap-2"><dt className="text-ink/60">Pitch</dt><dd className="tabular-nums">{pitch > 0 ? "+" : pitch < 0 ? "−" : ""}{Math.abs(pitch)} st</dd></div>
        </dl>
      </div>
      {level === 0 && <p className="mt-2 text-xs text-ink/65">Level is 0, so Osc {slot} is silent in the audition.</p>}

      <div className="mt-7 flex items-baseline justify-between gap-4">
        <label htmlFor={fieldId} className="text-[1.3rem] font-semibold tracking-[-0.01em]">Formula</label>
        <span className="text-xs text-ink/60">{edit.draft.length} / {formulaLimits.maxLength}</span>
      </div>
      <FormulaField
        id={fieldId}
        value={edit.draft}
        error={error}
        describedBy={statusId}
        inputRef={inputRef}
        onChange={onDraft}
        onSubmit={() => {
          if (status.kind === "valid") onApply();
        }}
      />
      <div id={statusId} aria-live="polite" className="mt-3 min-h-[4.25rem]">
        {error ? (
          <div className="flex items-start gap-3">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 size-6 shrink-0 text-alert">
              <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="M12 6.5v7" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
              <path d="M12 16.4v1.6" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
            </svg>
            <div className="min-w-0">
              <p className="text-[1.05rem] leading-snug">
                <span className="sr-only">Error: </span>
                {describeFormulaError(error)}
                {!localError && " The server rejected this formula."}
              </p>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[0.8rem] text-ink/70">
                <code className="font-mono break-all">{error.message}</code>
                {error.offset !== null && (
                  <button type="button" onClick={showError} className="underline underline-offset-2 hover:text-ink">
                    Select character {error.offset + 1}
                  </button>
                )}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-[0.95rem] text-ink/70">{hint}</p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 border-y border-ink/20 py-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onApply}
            disabled={status.kind !== "valid"}
            className="bg-ink px-8 py-2.5 text-[1.05rem] font-medium text-ivory transition-colors hover:bg-vermilion hover:text-ink disabled:cursor-not-allowed disabled:bg-ink/10 disabled:text-ink/40"
          >
            Apply
          </button>
          {canRevert && (
            <button type="button" onClick={onRevert} className="px-2 py-2.5 text-[0.95rem] underline underline-offset-4 hover:text-ink/70">
              Revert
            </button>
          )}
        </div>
        <span aria-hidden="true" className="hidden h-8 w-px bg-ink/25 sm:block" />
        <dl className="flex flex-wrap gap-x-10 gap-y-1 text-[0.95rem]">
          <div className="flex items-baseline gap-3"><dt className="font-mono font-bold">x</dt><dd>Phase</dd></div>
          <div className="flex items-baseline gap-3"><dt className="font-mono font-bold">w</dt><dd>Frame position</dd></div>
        </dl>
      </div>
      <p className="mt-2 text-xs text-ink/60">
        Also allowed: pi, numbers, + − * /, parentheses, sin( ) and cos( ). Baked into {formulaLimits.frameCount} frames of {formulaLimits.samplesPerFrame} samples.
      </p>
    </div>
  );
}
