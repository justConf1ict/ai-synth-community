import type {
  BuiltinWavetable, ControlTarget, EnvelopeSlot, LfoShape, LfoSlot, ModEnvelopeSlot, ModulationRoute, OscSlot,
} from './voice'

export type PatchOp =
  | { op: 'setWavetable'; osc: OscSlot; value: BuiltinWavetable }
  | { op: 'setWavetableFormula'; osc: OscSlot; formula: string }
  | { op: 'setWtPos' | 'setLevel' | 'setPan' | 'setPitch'; osc: OscSlot; value: number }
  | { op: 'setCutoffHz' | 'setResonance'; value: number }
  | { op: 'addLfo' | 'removeLfo'; lfo: LfoSlot }
  | { op: 'setLfoHz'; lfo?: LfoSlot; value: number }
  | { op: 'setLfoShape'; lfo?: LfoSlot; value: LfoShape }
  | { op: 'setLfoMode'; lfo: LfoSlot; value: 'loop' | 'oneShot' }
  | { op: 'addEnvelope' | 'removeEnvelope'; envelope: ModEnvelopeSlot }
  | { op: 'setAttack' | 'setHold' | 'setDecay' | 'setSustain' | 'setRelease'; envelope: EnvelopeSlot; value: number }
  | ({ op: 'connect' } & ModulationRoute)
  | { op: 'clearRoutes' }

type DiagnosticLocation = { opIndex: number | null; field: string; expected: string }
export type SynthDiagnostic = DiagnosticLocation & (
  | { code: 'InvalidField'; actual: unknown }
  | { code: 'AudioRateRouteForbidden'; source: string; target: ControlTarget }
  | { code: 'SelfFmRoutingError'; osc: OscSlot }
  | { code: 'ModulationCycleDetected'; cyclePath: OscSlot[] }
)
