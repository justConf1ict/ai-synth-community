import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExecuteAgentDesignStepAPI } from "@/apis";
import { clearSession, getSession, setSession } from "@/apis/session";
import type { AgentStepResponse } from "@/objects/agent";
import type { AuthResponse } from "@/objects/auth";
import type { CompiledDspGraph, OscSlot, PatchOp } from "@/objects/synth";
import type { SourceChoice } from "../components/OscillatorPanel";
import { describeDiagnostic } from "../functions/describe";
import {
  applyDraft,
  draftStatus,
  editorFromGraph,
  formulaErrorsFromDiagnostics,
  pendingOps,
  rebaseEditor,
  restoreFormula,
  revertDraft,
  setBuiltin,
  setDraft,
  setWtPos,
  type EditorState,
} from "../functions/editor";
import type { FormulaError } from "../functions/formula";
import { checkServer, loadServerPatch } from "../functions/server";
import { starterPatches } from "../functions/starters";
import { askBlocker, isUnauthorized, openStarter, requestMessage, revisionLabel, schemaProblem } from "../functions/studio";
import { useAudition } from "./useAudition";
import { tableForSource, voiceSettingsFor } from "../functions/voice";
import type { AskResult, OpenPatch, SaveState, ServerStatus } from "../objects/studio";

export type StudioDialog = "patches" | "ai";
type ServerErrors = Partial<Record<OscSlot, FormulaError>>;

/** All state and handlers of the synth studio page; the page index only renders what this returns. */
export function useSynthStudio() {
  const [server, setServer] = useState<ServerStatus>("checking");
  const [session, setSessionState] = useState<AuthResponse | null>(() => getSession());
  const [open, setOpen] = useState<OpenPatch>(() => openStarter(starterPatches[0]));
  const [editor, setEditor] = useState<EditorState>(() => editorFromGraph(open.graph));
  const [active, setActive] = useState<OscSlot>("A");
  const [serverErrors, setServerErrors] = useState<ServerErrors>({});
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [dialog, setDialog] = useState<StudioDialog | null>(null);

  // The patch on the bench when an awaited request returns; responses for a patch that was closed are dropped.
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    document.title = `${open.name} · AI SYNTH`;
  }, [open.name]);

  // Health check. The studio never waits for it: local starters are playable from the first render.
  const checkSeq = useRef(0);
  const check = useCallback(() => {
    const seq = ++checkSeq.current;
    setServer("checking");
    void checkServer().then(online => {
      if (seq === checkSeq.current) setServer(online ? "online" : "offline");
    });
  }, []);
  useEffect(() => {
    check();
    return () => {
      checkSeq.current++;
    };
  }, [check]);

  const updateSession = useCallback((next: AuthResponse | null) => {
    if (next) setSession(next);
    else clearSession();
    setSessionState(next);
  }, []);

  const load = useCallback((patch: OpenPatch) => {
    setOpen(patch);
    setEditor(editorFromGraph(patch.graph));
    setServerErrors({});
    setSave({ kind: "idle" });
  }, []);

  const changes = useMemo(() => pendingOps(editor, open.graph), [editor, open.graph]);
  const dirty = changes.length > 0;

  // What you hear: the opened graph with the working copy of both oscillators (always their last valid tables).
  const working = useMemo<CompiledDspGraph>(
    () => ({ ...open.graph, oscA: editor.A.osc, oscB: editor.B.osc }),
    [open.graph, editor.A.osc, editor.B.osc],
  );
  const voice = useMemo(() => voiceSettingsFor(working), [working]);
  const audition = useAudition(voice, open.id);

  const edit = editor[active];
  const source = edit.osc.wavetable;
  const table = useMemo(() => tableForSource(open.graph, source), [open.graph, source]);
  const draftHasError = draftStatus(edit).kind === "invalid" || serverErrors[active] !== undefined;

  const clearServerError = (slot: OscSlot) =>
    setServerErrors(errors => {
      if (!errors[slot]) return errors;
      const next = { ...errors };
      delete next[slot];
      return next;
    });

  const onDraft = (slot: OscSlot, draft: string) => {
    setEditor(state => setDraft(state, slot, draft));
    clearServerError(slot);
  };
  const onApply = (slot: OscSlot) => setEditor(state => applyDraft(state, slot).state);
  const onRevert = (slot: OscSlot) => {
    setEditor(state => revertDraft(state, slot));
    clearServerError(slot);
  };
  const onSource = (slot: OscSlot, choice: SourceChoice) =>
    setEditor(state => (choice === "formula" ? restoreFormula(state, slot) : setBuiltin(state, slot, choice)));
  const onWtPos = (value: number) => setEditor(state => setWtPos(state, active, value));

  const openDialog = (which: StudioDialog) => setDialog(which);
  const closeDialog = (which: StudioDialog) => setDialog(current => (current === which ? null : current));

  const discard = () => {
    setEditor(editorFromGraph(open.graph));
    setServerErrors({});
    setSave({ kind: "idle" });
  };

  /** `keepsEdits` is set when the new patch was created from the current sound, so nothing is lost. */
  const openPatch = (patch: OpenPatch, keepsEdits = false) => {
    if (dirty && !keepsEdits && !window.confirm(`Discard unsaved edits to ${open.name}?`)) return;
    load(patch);
    setDialog(null);
  };

  const changeSession = (next: AuthResponse | null) => {
    if (!next && open.origin === "server") {
      // A saved patch belongs to the account that is signing out.
      if (dirty && !window.confirm(`Signing out closes ${open.name} and discards its unsaved edits. Continue?`)) return;
      load(openStarter(starterPatches[0]));
    }
    updateSession(next);
  };

  const isCurrent = (patchId: string) => openRef.current.origin === "server" && openRef.current.id === patchId;

  const handleSaved = (response: AgentStepResponse, ops: PatchOp[], patchId: string) => {
    const result = response.result;
    switch (result.status) {
      case "applied": {
        const { revisionId, graph } = result;
        const problem = schemaProblem(graph);
        if (problem) {
          setSave({ kind: "error", message: `Saved as revision ${revisionLabel(revisionId)}, but ${problem}` });
          return;
        }
        setOpen(current => (current.origin === "server" && current.id === patchId ? { ...current, revisionId, graph } : current));
        setEditor(state => rebaseEditor(state, graph));
        setServerErrors({});
        setSave({ kind: "saved", revisionId });
        return;
      }
      case "rejected": {
        setServerErrors(formulaErrorsFromDiagnostics(result.diagnostics, ops));
        const details = result.diagnostics.map(describeDiagnostic).join(" ");
        setSave({ kind: "error", message: `The server rejected the changes. Nothing was saved.${details ? ` ${details}` : ""}` });
        return;
      }
      case "revisionConflict":
        setSave({ kind: "conflict" });
        return;
      case "providerUnavailable":
        // The provider's raw text is untrusted and not shown; the user gets a fixed English status.
        setSave({ kind: "error", message: "The server could not apply the changes right now. Nothing was saved. Try again in a moment." });
        return;
    }
  };

  const saving = useRef(false);
  const saveChanges = async () => {
    if (open.origin !== "server" || !dirty || saving.current) return;
    const ops = changes;
    const patchId = open.id;
    saving.current = true;
    setSave({ kind: "saving" });
    try {
      const response = await new ExecuteAgentDesignStepAPI(patchId, { operations: ops }).send();
      if (isCurrent(patchId)) handleSaved(response, ops, patchId);
    } catch (error) {
      if (isUnauthorized(error)) updateSession(null);
      if (isCurrent(patchId)) setSave({ kind: "error", message: requestMessage(error, "patch") });
    } finally {
      saving.current = false;
    }
  };

  const reload = async () => {
    if (open.origin !== "server") return;
    const patchId = open.id;
    try {
      const patch = await loadServerPatch(patchId);
      if (isCurrent(patchId)) load(patch);
    } catch (error) {
      if (isUnauthorized(error)) updateSession(null);
      if (isCurrent(patchId)) setSave({ kind: "error", message: requestMessage(error, "patch") });
    }
  };

  const blocker = askBlocker(
    { server, signedIn: session !== null, origin: open.origin, dirty, saving: save.kind === "saving" },
    { retry: check, openPatches: () => setDialog("patches"), save: () => void saveChanges() },
  );

  const ask = async (goal: string): Promise<AskResult> => {
    if (blocker) return { ok: false, message: blocker.text };
    if (open.origin !== "server") return { ok: false, message: "Ask AI edits saved patches only." };
    const patchId = open.id;
    try {
      const response = await new ExecuteAgentDesignStepAPI(patchId, { goal }).send();
      const result = response.result;
      if (result.status === "applied" && isCurrent(patchId)) {
        const { revisionId, graph } = result;
        const problem = schemaProblem(graph);
        if (problem) return { ok: false, message: `The AI saved revision ${revisionLabel(revisionId)}, but ${problem}` };
        setOpen(current => ({ ...current, revisionId, graph }));
        setEditor(editorFromGraph(graph));
        setServerErrors({});
        setSave({ kind: "idle" });
      }
      return { ok: true, response };
    } catch (error) {
      if (isUnauthorized(error)) updateSession(null);
      return { ok: false, message: requestMessage(error, "ai") };
    }
  };

  return {
    server,
    session,
    open,
    editor,
    active,
    setActive,
    serverErrors,
    save,
    dialog,
    openDialog,
    closeDialog,
    check,
    changes,
    dirty,
    working,
    audition,
    edit,
    source,
    table,
    draftHasError,
    onDraft,
    onApply,
    onRevert,
    onSource,
    onWtPos,
    discard,
    openPatch,
    changeSession,
    saveChanges: () => void saveChanges(),
    reload: () => void reload(),
    blocker,
    ask,
  };
}
