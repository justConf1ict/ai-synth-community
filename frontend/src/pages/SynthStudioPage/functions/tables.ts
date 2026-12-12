import type { BuiltinWavetable, Wavetable, WavetableSource } from "@/objects/synth";
import { compileFormula, formulaLimits } from "./formula";

export const bassFormula = "0.6*sin(x) + 0.4*sin(x + 4*w*sin(7*x))";

/** Mirror of Wavetable.builtins in the backend; replaced by ListWavetables data when the server answers. */
export const localBuiltinTables: Wavetable[] = [
  { id: "basic", format: "sineHarmonics", frames: [[1, 0, 0, 0, 0, 0], [0.47, 0.2, 0.13, 0.09, 0.06, 0.05]] },
  { id: "reed", format: "sineHarmonics", frames: [[0.75, 0, 0.17, 0, 0.08, 0], [0.36, 0, 0.42, 0, 0.22, 0]] },
];

export const builtinNames: Record<BuiltinWavetable, string> = { basic: "Basic", reed: "Reed" };

export function sourceKey(source: WavetableSource): string {
  return typeof source === "string" ? `builtin:${source}` : `formula:v${source.version}:${source.formula}`;
}

export function tableFor(tables: readonly Wavetable[], source: WavetableSource) {
  const key = sourceKey(source);
  return tables.find(({ id }) => sourceKey(id) === key);
}

export function tableName(source: WavetableSource) {
  return typeof source === "string" ? builtinNames[source] ?? source : "Formula";
}

const formulaTables = new Map<string, Wavetable>();

/** Resolves a table in the browser: the builtin mirror, or a formula baked by the offline sampler. */
export function localTableFor(source: WavetableSource): Wavetable | null {
  if (typeof source === "string") return localBuiltinTables.find(table => table.id === source) ?? null;
  if (source.version !== formulaLimits.version) return null;
  const cached = formulaTables.get(source.formula);
  if (cached) return cached;
  const result = compileFormula(source.formula);
  if (!result.ok) return null;
  const table: Wavetable = { id: source, format: "cycleSamples", frames: result.frames };
  formulaTables.set(source.formula, table);
  if (formulaTables.size > 32) {
    const oldest = formulaTables.keys().next().value;
    if (oldest !== undefined) formulaTables.delete(oldest);
  }
  return table;
}

export interface FramePosition {
  /** Fractional frame index, wtPos * (count - 1). */
  exact: number;
  lower: number;
  upper: number;
  /** Weight of the upper frame. */
  mix: number;
  nearest: number;
}

/** Graph contract: p = wtPos * (frames - 1); adjacent frames are mixed by the fractional part of p. */
export function framePosition(count: number, wtPos: number): FramePosition {
  if (count <= 1) return { exact: 0, lower: 0, upper: 0, mix: 0, nearest: 0 };
  const exact = Math.min(Math.max(Number.isFinite(wtPos) ? wtPos : 0, 0), 1) * (count - 1);
  const lower = Math.min(Math.floor(exact), count - 1);
  const upper = Math.min(lower + 1, count - 1);
  return { exact, lower, upper, mix: exact - lower, nearest: Math.round(exact) };
}

export function frameAt(table: Wavetable, index: number, phase: number) {
  const frame = table.frames[index];
  if (!frame || frame.length === 0) return 0;
  if (table.format === "sineHarmonics") {
    let value = 0;
    for (let i = 0; i < frame.length; i++) value += frame[i] * Math.sin(2 * Math.PI * (i + 1) * phase);
    return value;
  }
  const x = phase * frame.length;
  const i = Math.floor(x);
  const a = frame[i % frame.length], b = frame[(i + 1) % frame.length];
  return a + (x - i) * (b - a);
}

/** The waveform heard at a table position, mixing the two neighbouring frames. */
export function waveAt(table: Wavetable, wtPos: number, phase: number) {
  const { lower, upper, mix } = framePosition(table.frames.length, wtPos);
  const a = frameAt(table, lower, phase);
  return mix === 0 ? a : a + mix * (frameAt(table, upper, phase) - a);
}

/** Fourier coefficients in PeriodicWave layout: index k is harmonic k, index 0 (DC) is ignored. */
export interface Harmonics {
  real: number[];
  imag: number[];
}

const silent: Harmonics = { real: [0, 0], imag: [0, 0] };
const spectra = new WeakMap<number[], Harmonics>();
const trig = new Map<number, { cos: Float64Array; sin: Float64Array }>();

function trigTable(n: number) {
  let table = trig.get(n);
  if (!table) {
    const cos = new Float64Array(n), sin = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      cos[i] = Math.cos((2 * Math.PI * i) / n);
      sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    table = { cos, sin };
    trig.set(n, table);
  }
  return table;
}

function spectrumOf(frame: number[], format: Wavetable["format"]): Harmonics {
  const cached = spectra.get(frame);
  if (cached) return cached;
  let result: Harmonics;
  if (format === "sineHarmonics") {
    // Graph contract: cosine terms are zero and the sine terms are the coefficients after a leading zero.
    result = frame.length === 0 ? silent : { real: new Array<number>(frame.length + 1).fill(0), imag: [0, ...frame] };
  } else {
    const n = frame.length;
    const count = Math.floor(n / 2); // harmonics 1 .. n/2 - 1; Nyquist is dropped
    if (count < 2) result = silent;
    else {
      const { cos, sin } = trigTable(n);
      const real = new Array<number>(count).fill(0), imag = new Array<number>(count).fill(0);
      for (let k = 1; k < count; k++) {
        let re = 0, im = 0;
        for (let i = 0; i < n; i++) {
          const index = (k * i) % n;
          re += frame[i] * cos[index];
          im += frame[i] * sin[index];
        }
        real[k] = (2 * re) / n;
        imag[k] = (2 * im) / n;
      }
      result = { real, imag };
    }
  }
  spectra.set(frame, result);
  return result;
}

/** Harmonics of the waveform at a table position, for a band-limited PeriodicWave. */
export function harmonicsAt(table: Wavetable, wtPos: number): Harmonics {
  if (table.frames.length === 0) return silent;
  const { lower, upper, mix } = framePosition(table.frames.length, wtPos);
  const a = spectrumOf(table.frames[lower], table.format);
  if (mix === 0 || upper === lower) return a;
  const b = spectrumOf(table.frames[upper], table.format);
  const size = Math.max(a.real.length, b.real.length);
  const real = new Array<number>(size), imag = new Array<number>(size);
  for (let k = 0; k < size; k++) {
    real[k] = (a.real[k] ?? 0) * (1 - mix) + (b.real[k] ?? 0) * mix;
    imag[k] = (a.imag[k] ?? 0) * (1 - mix) + (b.imag[k] ?? 0) * mix;
  }
  return { real, imag };
}
