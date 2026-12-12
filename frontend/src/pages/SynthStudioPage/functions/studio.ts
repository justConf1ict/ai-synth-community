import { ApiError } from "@/apis/request";
import type { AgentOutcome } from "@/objects/agent";
import type { CompiledDspGraph } from "@/objects/synth";
import type { Blocker, OpenPatch, ServerStatus } from "../objects/studio";
import { describeApiError } from "./describe";
import { compileLocal, type StarterPatch } from "./starters";

/** The compiled graph schema this studio reads. Graphs with any other version are refused, never guessed. */
export const supportedSchemaVersion = 5;

/** An error whose message is already written for people and can be shown as is. */
export class StudioError extends Error {}

/** Returns a sentence fragment describing a schema mismatch, or null when the graph can be used. */
export function schemaProblem(graph: CompiledDspGraph): string | null {
  const version = (graph as { schemaVersion?: unknown }).schemaVersion;
  if (version === supportedSchemaVersion) return null;
  const found = typeof version === "number" || typeof version === "string" ? String(version) : "unknown";
  return `its graph uses schema ${found}, and this studio reads schema ${supportedSchemaVersion}.`;
}

export function openStarter(starter: StarterPatch): OpenPatch {
  return { origin: "local", id: starter.id, name: starter.name, revisionId: null, graph: compileLocal(starter.patch) };
}

export function revisionLabel(revisionId: string | null): string {
  if (!revisionId) return "unknown";
  return revisionId.length > 8 ? revisionId.slice(0, 8) : revisionId;
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export type StudioRequest = "auth" | "patch" | "ai" | "general";

/** English text for any failed studio request, including rate limits and expired sessions. */
export function requestMessage(error: unknown, context: StudioRequest = "general"): string {
  if (error instanceof StudioError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return context === "ai"
        ? "AI requests are limited right now. Nothing changed. Wait a moment, then ask again."
        : "Too many requests right now. Wait a moment and try again.";
    }
    if (error.status === 401 && context !== "auth") return "Your session has ended. Sign in again from Patches.";
    if (error.status === 403) return "This account is not allowed to do that.";
  }
  return describeApiError(error, context === "ai" ? "patch" : context);
}

export interface AskContext {
  server: ServerStatus;
  signedIn: boolean;
  origin: OpenPatch["origin"];
  dirty: boolean;
  saving: boolean;
}

export interface AskActions {
  retry(): void;
  openPatches(): void;
  save(): void;
}

/** Why Ask AI cannot run right now, with the one action that moves the user forward. Null when it can run. */
export function askBlocker(context: AskContext, actions: AskActions): Blocker | null {
  if (context.server === "checking") return { text: "Connecting to the AI SYNTH server…" };
  if (context.server === "offline") {
    return {
      text: "The AI SYNTH server is offline, so Ask AI is unavailable. Local sounds keep playing.",
      action: { label: "Retry connection", run: actions.retry },
    };
  }
  if (!context.signedIn) {
    return { text: "Sign in to ask AI to edit one of your saved patches.", action: { label: "Open Patches", run: actions.openPatches } };
  }
  if (context.origin === "local") {
    return {
      text: "Ask AI edits saved patches. Local starters stay in this browser, so create or open a saved patch first.",
      action: { label: "Open Patches", run: actions.openPatches },
    };
  }
  if (context.saving) return { text: "Saving your oscillator edits…" };
  if (context.dirty) {
    return {
      text: "Save your oscillator edits first, so the AI starts from the saved revision.",
      action: { label: "Save changes", run: actions.save },
    };
  }
  return null;
}

/** One-sentence summary of an agent step result. Nothing here claims more than the server reported. */
export function outcomeHeadline(result: AgentOutcome): string {
  switch (result.status) {
    case "applied":
      return `Applied as revision ${revisionLabel(result.revisionId)}. The studio now plays it.`;
    case "rejected":
      return "The patch validator rejected the proposed edit. Nothing changed.";
    case "providerUnavailable":
      return `The AI provider is unavailable, so nothing changed.${result.message && /^[\x20-\x7e]*$/.test(result.message) ? ` Provider says: ${result.message.slice(0, 240)}` : ""}`;
    case "revisionConflict":
      return "The patch changed on the server before the edit could apply. Reload it from Patches, then ask again.";
  }
  return "The server returned a result this studio does not recognise.";
}
