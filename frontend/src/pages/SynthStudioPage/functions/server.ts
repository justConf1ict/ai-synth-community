import { CreatePatchAPI, ExecuteAgentDesignStepAPI, GetPatchDetailAPI, HealthAPI, ListUserPatchesAPI } from "@/apis";
import type { CompiledDspGraph, PatchDetail, PatchSummary } from "@/objects/synth";
import type { OpenPatch } from "../objects/studio";
import { describeDiagnostic } from "./describe";
import { requestMessage, revisionLabel, schemaProblem, StudioError } from "./studio";
import { patchFromGraph, patchOpsBetween } from "./transfer";

/** True when the health endpoint answers. Never rejects, so the studio can keep booting offline. */
export async function checkServer(): Promise<boolean> {
  if (typeof location !== "undefined" && location.protocol === "file:") return false;
  try {
    await new HealthAPI().send();
    return true;
  } catch {
    return false;
  }
}

/** A saved patch as the studio opens it. Graphs outside the supported schema are refused. */
export function openFromDetail(detail: PatchDetail): OpenPatch {
  const problem = schemaProblem(detail.graph);
  if (problem) throw new StudioError(`“${detail.name}” cannot be opened: ${problem}`);
  return { origin: "server", id: detail.patchId, name: detail.name, revisionId: detail.revisionId, graph: detail.graph };
}

export async function loadServerPatch(patchId: string): Promise<OpenPatch> {
  return openFromDetail(await new GetPatchDetailAPI(patchId).send());
}

export function listPatches(): Promise<PatchSummary[]> {
  return new ListUserPatchesAPI().send();
}

export type CreateResult =
  /** The new patch, carrying the requested sound when one was given. */
  | { kind: "opened"; patch: OpenPatch }
  /** The patch exists on the server but kept the backend default sound. */
  | { kind: "partial"; patch: OpenPatch | null; message: string };

/**
 * Creates a saved patch. With a sound, the backend default is turned into that sound by one submitted batch
 * of PatchOps through the agent step endpoint, the only write path the backend offers for patch contents.
 */
export async function createPatch(name: string, sound: CompiledDspGraph | null): Promise<CreateResult> {
  const detail = await new CreatePatchAPI(name).send();
  const created = openFromDetail(detail);
  if (!sound) return { kind: "opened", patch: created };

  const operations = patchOpsBetween(detail.patch, patchFromGraph(sound));
  if (operations.length === 0) return { kind: "opened", patch: created };

  const partial = (reason: string): CreateResult => ({
    kind: "partial",
    patch: created,
    message: `Created “${detail.name}” with the default sound, but the current sound could not be copied. ${reason}`,
  });

  try {
    const { result } = await new ExecuteAgentDesignStepAPI(detail.patchId, { operations }).send();
    switch (result.status) {
      case "applied": {
        const problem = schemaProblem(result.graph);
        if (problem) {
          return { kind: "partial", patch: null, message: `Created “${detail.name}” at revision ${revisionLabel(result.revisionId)}, but ${problem}` };
        }
        return { kind: "opened", patch: { ...created, revisionId: result.revisionId, graph: result.graph } };
      }
      case "rejected":
        return partial(`The server rejected the copy. ${result.diagnostics.map(describeDiagnostic).join(" ")}`.trim());
      case "revisionConflict":
        return partial("The new patch changed on the server during the copy.");
      case "providerUnavailable":
        return partial("The server could not apply the copy.");
    }
    return partial("The server returned an unrecognised result.");
  } catch (error) {
    return partial(requestMessage(error, "patch"));
  }
}
