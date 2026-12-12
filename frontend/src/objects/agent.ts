import type { CompiledDspGraph, PatchOp, SynthDiagnostic } from './synth'

export type AgentOutcome =
  | { status: 'applied'; revisionId: string; graph: CompiledDspGraph }
  | { status: 'rejected'; diagnostics: SynthDiagnostic[] }
  | { status: 'providerUnavailable'; message: string }
  | { status: 'revisionConflict' }

export type AgentStatus = AgentOutcome['status']
export interface AgentAttempt {
  source: 'submitted' | 'model'
  operations: unknown
  diagnostics: SynthDiagnostic[]
}

export interface AgentStepResponse {
  sessionId: string
  baseRevisionId: string
  attempts: AgentAttempt[]
  result: AgentOutcome
}

export interface AgentSessionSummary {
  sessionId: string
  baseRevisionId: string
  goal: string | null
  status: AgentStatus
}

export interface ReplayAttempt extends AgentAttempt {
  recordedDiagnostics: SynthDiagnostic[]
  graph: CompiledDspGraph | null
}

export interface AgentReplayResponse {
  sessionId: string
  baseRevisionId: string
  recordedStatus: AgentStatus
  recordedRevisionId: string | null
  recordedMessage: string | null
  attempts: ReplayAttempt[]
  historical: boolean
}

export interface AgentToolSpec {
  batch: string
  operations: Record<PatchOp['op'], Record<string, unknown>>
  rules: string[]
  example: PatchOp[]
  formulaBassExample: PatchOp[]
  twoPeakVolumeExample: PatchOp[]
  shorterTailExample: PatchOp[]
  filterEnvelopeExample: PatchOp[]
}
