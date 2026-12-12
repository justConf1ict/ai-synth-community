import { ApiError } from "@/apis/request";
import type { SynthDiagnostic } from "@/objects/synth";

export type RequestContext = "auth" | "patch" | "general";

/** English text for a failed request. Server messages are appended where they add detail. */
export function describeApiError(error: unknown, context: RequestContext = "general"): string {
  if (error instanceof ApiError) {
    const detail = /^[\x20-\x7e]*$/.test(error.message ?? "") ? (error.message ?? "").trim().slice(0, 240) : "";
    const server = detail ? ` Server says: ${detail}` : "";
    if (error.status === 401) return context === "auth" ? "Username or password is incorrect." : "Sign in to continue.";
    if (error.status === 404) return context === "patch" ? "That patch was not found for this account." : `Not found.${server}`;
    if (error.status === 409) return context === "auth" ? "That username is already taken." : `The patch changed on the server.${server}`;
    if (error.status === 400) {
      return context === "auth"
        ? "Use a username of 3–80 characters and a password of 6–1024 characters."
        : `The server rejected the request.${server}`;
    }
    if (error.status >= 500) return "The server could not complete the request. Try again shortly.";
    return `Request failed (HTTP ${error.status}).`;
  }
  if (error instanceof Error && error.message === "timeout") return "The server did not respond in time.";
  return "Could not reach the AI SYNTH server.";
}

function truncate(text: string, length: number) {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}

function preview(value: unknown) {
  return truncate(JSON.stringify(value) ?? "nothing", 60);
}

const at = (opIndex: number | null) => (opIndex === null ? "" : `Operation ${opIndex + 1}: `);

export function describeDiagnostic(diagnostic: SynthDiagnostic): string {
  switch (diagnostic.code) {
    case "InvalidField":
      return `${at(diagnostic.opIndex)}${diagnostic.field} expected ${diagnostic.expected}; got ${preview(diagnostic.actual)}.`;
    case "AudioRateRouteForbidden":
      return `${at(diagnostic.opIndex)}${diagnostic.source} cannot modulate ${diagnostic.target}; expected ${diagnostic.expected}.`;
    case "SelfFmRoutingError":
      return `${at(diagnostic.opIndex)}Osc ${diagnostic.osc} cannot phase-modulate itself.`;
    case "ModulationCycleDetected":
      return `${at(diagnostic.opIndex)}Modulation cycle ${diagnostic.cyclePath.join(" → ")}.`;
    default:
      return "Unrecognised diagnostic from the server.";
  }
}

/** Readable lines for an attempt's raw operations. Output is plain text and rendered escaped. */
export function summarizeOperations(operations: unknown): string[] {
  if (typeof operations === "string") return [`Unreadable model output: ${truncate(operations, 160)}`];
  if (!Array.isArray(operations)) return [truncate(JSON.stringify(operations) ?? "nothing", 160)];
  return operations.slice(0, 64).map((item: unknown) => {
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      const { op, ...rest } = item as Record<string, unknown>;
      if (typeof op === "string") {
        const args = Object.entries(rest).map(([key, value]) => `${key}=${truncate(JSON.stringify(value) ?? "", 60)}`);
        return [op, ...args].join(" ");
      }
    }
    return truncate(JSON.stringify(item) ?? "nothing", 160);
  });
}

export function routeSourceLabel(source: string) {
  const lfo = /^lfo(\d+)$/.exec(source);
  if (lfo) return `LFO ${lfo[1]}`;
  const env = /^env(\d)$/.exec(source);
  if (env) return `ENV ${env[1]}`;
  const osc = /^osc([AB])$/.exec(source);
  if (osc) return `Osc ${osc[1]}`;
  return source;
}

const targetNames: Record<string, string> = { phaseFm: "Phase FM", pan: "Pan", wtPos: "WT Position" };

export function routeTargetLabel(target: string) {
  const perOsc = /^(phaseFm|pan|wtPos)([AB])$/.exec(target);
  if (perOsc) return `${targetNames[perOsc[1]]} ${perOsc[2]}`;
  if (target === "cutoff") return "Cutoff";
  if (target === "volume") return "Volume";
  return target;
}

export function formatDepth(depth: number) {
  return `${depth < 0 ? "−" : "+"}${Math.abs(depth).toFixed(2)}`;
}

export function formatPan(pan: number) {
  if (Math.abs(pan) < 0.005) return "C";
  return `${pan < 0 ? "L" : "R"} ${Math.abs(pan).toFixed(2)}`;
}
