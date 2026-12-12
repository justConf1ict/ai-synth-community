import assert from 'node:assert/strict'
import test from 'node:test'
import { createRenderer } from '../src/pages/SynthStudioPage/functions/modulation-dsp.mjs'

const rate = 48000
const env = { attackSeconds: 0.004, holdSeconds: 0, decaySeconds: 0, sustain: 1, releaseSeconds: 0.05 }
const oscillator = { wavetable: 'basic', wtPos: 0, level: 0.6, pan: 0, pitch: 0 }

function graph(changes = {}) {
  return {
    schemaVersion: 5, oscA: { ...oscillator }, oscB: { ...oscillator, level: 0, pitch: 12 },
    oscillatorOrder: ['A', 'B'], wavetables: [{ id: 'basic', format: 'sineHarmonics', frames: [[1], [1]] }],
    lfos: [], cutoffHz: 16000, resonance: 0, routes: [], amplitudeEnvelope: env, modEnvelopes: {},
    fmDepthRadiansAtFullScale: 2 * Math.PI, cutoffDepthOctavesAtFullScale: 4, ...changes,
  }
}

function render(g, count = rate) {
  const synth = createRenderer(g, rate)
  synth.noteOn('voice', 57)
  const left = new Float32Array(count), right = new Float32Array(count)
  synth.render(left, right)
  assert.ok(left.every(Number.isFinite) && right.every(Number.isFinite))
  return { synth, left, right }
}

const rms = (array, begin, end) => Math.sqrt(array.subarray(begin, end).reduce((s, x) => s + x * x, 0) / (end - begin))

test('velocity scales a routed voice before the shared output limiter', () => {
  const levels = [42, 84].map(velocity => {
    const synth = createRenderer(graph(), rate)
    const left = new Float32Array(4096)
    synth.noteOn('key', 60, velocity)
    synth.render(left, new Float32Array(left.length))
    return rms(left, 0, left.length)
  })
  assert.ok(levels[0] > 0 && Math.abs(levels[1] / levels[0] - 2) < 1e-5)
})

test('FM changes the waveform even with its source oscillator muted in the mix', () => {
  const clean = render(graph())
  const fm = render(graph({ oscillatorOrder: ['B', 'A'], routes: [{ source: 'oscB', target: 'phaseFmA', depth: 0.3 }] }))
  let squareDifference = 0
  for (let i = 4800; i < 9600; i++) squareDifference += (fm.left[i] - clean.left[i]) ** 2
  assert.ok(rms(clean.left, 4800, 9600) > 0.01)
  assert.ok(Math.sqrt(squareDifference / 4800) > 0.02)
})

test('one-shot LFO audibly sweeps the low-pass cutoff and holds its endpoint', () => {
  const bright = { ...oscillator, pitch: 24 }
  const g = graph({
    oscA: bright, cutoffHz: 880,
    lfos: [{ slot: 1, rateHz: 1, mode: 'oneShot', shape: { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] } }],
    routes: [{ source: 'lfo1', target: 'cutoff', depth: 0.75 }],
  })
  const {left} = render(g, 2 * rate)
  const early = rms(left, 4800, 9600)
  const late = rms(left, 52800, 57600)
  const held = rms(left, 81600, 86400)
  assert.ok(late > 3 * early, 'bright tone must emerge as cutoff rises')
  assert.ok(Math.abs(held - late) < late * 0.03, 'one-shot must hold its final value')
})

test('release of a modulated voice reaches silence with bounded finite audio', () => {
  const g = graph({
    lfos: [{ slot: 1, rateHz: 2, mode: 'loop', shape: 'sine' }],
    routes: [{ source: 'lfo1', target: 'volume', depth: 0.4 }],
  })
  const {synth} = render(g, 2400)
  synth.noteOff('voice')
  const left = new Float32Array(9600), right = new Float32Array(9600)
  synth.render(left, right)
  assert.ok(left.every(Number.isFinite) && right.every(Number.isFinite))
  assert.ok(rms(left, 0, 1000) > 0.01)
  assert.equal(rms(left, 7000, 8000), 0)
})
