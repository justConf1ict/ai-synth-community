import { useId, useRef, useState, type FormEvent } from "react";
import type { AgentAttempt, AgentStatus, AgentStepResponse } from "@/objects/agent";
import { describeDiagnostic, summarizeOperations } from "../functions/describe";
import { outcomeHeadline, revisionLabel } from "../functions/studio";
import type { AskResult, Blocker } from "../objects/studio";

interface Props {
  blocker: Blocker | null;
  patchName: string;
  revisionId: string | null;
  onAsk(goal: string): Promise<AskResult>;
}

interface Entry {
  id: number;
  goal: string;
  result: AskResult;
}

const heading = "text-[1.3rem] font-semibold tracking-[-0.01em]";
const suggestions = ["Make Osc A brighter", "Give the sound a slower attack", "Shorten the release tail"];

const statusLabels: Record<AgentStatus, string> = {
  applied: "Applied",
  rejected: "Rejected",
  providerUnavailable: "AI unavailable",
  revisionConflict: "Conflict",
};

export function AskAiPanel({ blocker, patchName, revisionId, onAsk }: Props) {
  const [goal, setGoal] = useState("");
  const [pending, setPending] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const nextId = useRef(1);
  const form = useRef<HTMLFormElement>(null);
  const goalId = useId();
  const helpId = useId();
  const canAsk = !blocker && !pending && goal.trim() !== "";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = goal.trim();
    if (!text || pending || blocker) return;
    setPending(true);
    try {
      const result = await onAsk(text);
      setEntries(previous => [{ id: nextId.current++, goal: text, result }, ...previous].slice(0, 20));
      if (result.ok && result.response.result.status === "applied") setGoal("");
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-8">
      <p className="text-[1rem] text-ink/80">
        Describe a change to <span className="font-semibold text-ink">{patchName}</span>. The AI proposes patch operations; the server
        validates them and saves a new revision only if they pass.
      </p>

      {blocker ? (
        <div role="status" className="border-l-4 border-vermilion bg-vermilion/10 py-3 pl-4 pr-3">
          <p className="text-[1rem]">{blocker.text}</p>
          {blocker.action && (
            <button
              type="button"
              onClick={blocker.action.run}
              className="mt-3 border-[1.5px] border-ink px-4 py-1.5 text-[0.95rem] transition-colors hover:bg-ink hover:text-ivory"
            >
              {blocker.action.label}
            </button>
          )}
        </div>
      ) : (
        <p className="text-sm text-ink/70">Starts from saved revision {revisionLabel(revisionId)}.</p>
      )}

      <form ref={form} onSubmit={submit} aria-busy={pending}>
        <label htmlFor={goalId} className={heading}>What should change?</label>
        <textarea
          id={goalId}
          value={goal}
          rows={4}
          onChange={event => setGoal(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              form.current?.requestSubmit();
            }
          }}
          aria-describedby={helpId}
          placeholder="A darker bass with a slow sweep through the table"
          className="mt-3 block w-full resize-y border-[1.5px] border-ink bg-ivory px-3 py-2.5 text-[1.05rem] leading-snug placeholder:text-ink/40"
        />
        <p id={helpId} className="mt-2 text-xs text-ink/65">Press Ctrl+Enter or ⌘+Enter to send.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {suggestions.map(suggestion => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setGoal(suggestion)}
              className="border border-ink/40 px-3 py-1 text-sm hover:border-ink"
            >
              {suggestion}
            </button>
          ))}
        </div>
        <button
          type="submit"
          disabled={!canAsk}
          className="mt-5 bg-ink px-7 py-2.5 text-[1.05rem] font-medium text-ivory transition-colors hover:bg-vermilion hover:text-ink disabled:cursor-not-allowed disabled:bg-ink/10 disabled:text-ink/40"
        >
          {pending ? "Asking…" : "Ask AI"}
        </button>
      </form>

      <section aria-labelledby="ask-history-heading">
        <h3 id="ask-history-heading" className={heading}>This session</h3>
        <div aria-live="polite">
          {entries.length === 0 ? (
            <p className="mt-2 text-[0.95rem] text-ink/70">No requests yet. Every result appears here, including rejected proposals.</p>
          ) : (
            <ol className="mt-3 border-t border-ink/20">
              {entries.map(entry => <EntryView key={entry.id} entry={entry} />)}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}

function EntryView({ entry }: { entry: Entry }) {
  return (
    <li className="border-b border-ink/20 py-4">
      <p className="break-words text-sm text-ink/65">“{entry.goal}”</p>
      {entry.result.ok ? (
        <Outcome response={entry.result.response} />
      ) : (
        <p className="mt-1.5 text-[1rem] text-alert">
          <span className="font-semibold">Request failed.</span> {entry.result.message}
        </p>
      )}
    </li>
  );
}

function Outcome({ response }: { response: AgentStepResponse }) {
  const { result, attempts } = response;
  const applied = result.status === "applied";
  return (
    <>
      <p className={`mt-1.5 text-[1rem] ${applied ? "" : "text-alert"}`}>
        <span className={`mr-2 inline-block border px-1.5 align-[0.1em] text-[0.7rem] uppercase tracking-[0.12em] ${applied ? "border-ink" : "border-alert"}`}>
          {statusLabels[result.status] ?? "Unknown"}
        </span>
        {outcomeHeadline(result)}
      </p>
      {result.status === "rejected" && result.diagnostics.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {result.diagnostics.map((diagnostic, index) => <li key={index}>{describeDiagnostic(diagnostic)}</li>)}
        </ul>
      )}
      {attempts.length > 0 && (
        <details className="mt-3">
          <summary className="text-sm underline underline-offset-4">
            {attempts.length} {attempts.length === 1 ? "attempt" : "attempts"}
          </summary>
          <ol>
            {attempts.map((attempt, index) => <AttemptView key={index} attempt={attempt} index={index} />)}
          </ol>
        </details>
      )}
      <p className="mt-2 text-xs text-ink/55">
        Session {revisionLabel(response.sessionId)} · from revision {revisionLabel(response.baseRevisionId)}
      </p>
    </>
  );
}

function AttemptView({ attempt, index }: { attempt: AgentAttempt; index: number }) {
  const lines = summarizeOperations(attempt.operations);
  return (
    <li className="mt-3 border-l-2 border-ink/25 pl-3">
      <p className="text-sm font-semibold">
        Attempt {index + 1} · {attempt.source === "model" ? "AI proposal" : "Submitted operations"}
      </p>
      {lines.length === 0 ? (
        <p className="text-xs text-ink/65">No operations.</p>
      ) : (
        <ul className="mt-1 space-y-0.5 break-all font-mono text-xs">
          {lines.map((line, lineIndex) => <li key={lineIndex}>{line}</li>)}
        </ul>
      )}
      {attempt.diagnostics.length > 0 ? (
        <ul className="mt-1.5 space-y-0.5 text-xs text-alert">
          {attempt.diagnostics.map((diagnostic, diagnosticIndex) => <li key={diagnosticIndex}>{describeDiagnostic(diagnostic)}</li>)}
        </ul>
      ) : (
        <p className="mt-1.5 text-xs text-ink/65">No diagnostics.</p>
      )}
    </li>
  );
}
