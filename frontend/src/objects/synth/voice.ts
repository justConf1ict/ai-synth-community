export type OscSlot = 'A' | 'B'
export type BuiltinWavetable = 'basic' | 'reed'
export type WavetableSource = BuiltinWavetable | { version: 1; formula: string }
export type LfoSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10
export type ModEnvelopeSlot = 2 | 3 | 4
export type EnvelopeSlot = 1 | ModEnvelopeSlot
export type LfoShape = 'sine' | 'triangle' | 'square' | 'saw' | { points: { x: number; y: number }[] }

export interface Wavetable {
  id: WavetableSource
  format: 'sineHarmonics' | 'cycleSamples'
  frames: number[][]
}

export interface Oscillator {
  wavetable: WavetableSource
  wtPos: number
  level: number
  pan: number
  pitch: number
}

export interface Adsr {
  attackSeconds: number
  holdSeconds: number
  decaySeconds: number
  sustain: number
  releaseSeconds: number
}

export interface Lfo {
  slot: LfoSlot
  rateHz: number
  shape: LfoShape
  mode: 'loop' | 'oneShot'
}

export type PhaseTarget = `phaseFm${OscSlot}`
export type ControlTarget = PhaseTarget | `pan${OscSlot}` | `wtPos${OscSlot}` | 'cutoff' | 'volume'
export type EnvelopeSource = `env${ModEnvelopeSlot}`
export type ControlSource = `lfo${LfoSlot}` | EnvelopeSource
export type ModulationRoute =
  | { source: `osc${OscSlot}`; target: PhaseTarget; depth: number }
  | { source: ControlSource; target: ControlTarget; depth: number }
export type ModEnvelopes = Partial<Record<EnvelopeSource, Adsr>>

export interface SynthPatch {
  oscA: Oscillator
  oscB: Oscillator
  filter: { cutoffHz: number; resonance: number }
  ampEnvelope: Adsr
  modEnvelopes: ModEnvelopes
  lfos: Lfo[]
  routes: ModulationRoute[]
}

export interface CompiledDspGraph {
  schemaVersion: 5
  oscA: Oscillator
  oscB: Oscillator
  oscillatorOrder: OscSlot[]
  wavetables: Wavetable[]
  lfos: Lfo[]
  cutoffHz: number
  resonance: number
  routes: ModulationRoute[]
  amplitudeEnvelope: Adsr
  modEnvelopes: ModEnvelopes
  fmDepthRadiansAtFullScale: number
  cutoffDepthOctavesAtFullScale: number
}

export interface PatchSummary { patchId: string; name: string; revisionId: string }
export interface PatchDetail extends PatchSummary { patch: SynthPatch; graph: CompiledDspGraph }
