import type { AgentStepResponse } from "@/objects/agent";
import type { CompiledDspGraph } from "@/objects/synth";

export type ServerStatus = "checking" | "online" | "offline";

/** The patch on the bench: a local starter, or a saved backend patch at a known revision. */
export interface OpenPatch {
  origin: "local" | "server";
  /** Starter id for local patches, patchId for server patches. */
  id: string;
  name: string;
  revisionId: string | null;
  graph: CompiledDspGraph;
}

export type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; revisionId: string }
  | { kind: "error"; message: string }
  | { kind: "conflict" };

export type AskResult = { ok: true; response: AgentStepResponse } | { ok: false; message: string };

export interface Blocker {
  text: string;
  action?: { label: string; run(): void };
}
