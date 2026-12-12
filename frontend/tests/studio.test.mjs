import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const frontend = new URL('../', import.meta.url)
const entry = fileURLToPath(new URL('./fixtures/studio-entry.ts', import.meta.url))
const output = await build({
  configFile: false, logLevel: 'silent',
  build: { write: false, minify: false, lib: { entry, formats: ['es'], fileName: 'studio-test' } },
})
const { code } = output[0].output[0]
const studio = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))

test('local studio graph uses the Scala compiler schema', async () => {
  const scalaCompiler = new URL('../backend/src/main/scala/services/synth/utils/SynthCompiler.scala', frontend)
  const compiler = await readFile(scalaCompiler, 'utf8')
  assert.equal(studio.compileLocal(studio.starterPatches[0].patch).schemaVersion, Number(compiler.match(/schemaVersion\s*=\s*(\d+)/)[1]))
})

test('an invalid draft preserves the playable oscillator and emits no server mutation', () => {
  const graph = studio.compileLocal(studio.starterPatches[0].patch)
  const initial = studio.editorFromGraph(graph)
  const invalid = studio.setDraft(initial, 'A', 'sin(x')
  const rejected = studio.applyDraft(invalid, 'A')
  assert.equal(rejected.state, invalid)
  assert.equal(rejected.state.A.osc.wavetable, initial.A.osc.wavetable)
  assert.equal(rejected.state.B, initial.B)
  assert.match(studio.describeFormulaError(rejected.error), /Missing closing parenthesis/)
  assert.deepEqual(studio.pendingOps(invalid, graph), [])
})

test('valid local oscillator edits emit the Scala PatchOp payload shape', () => {
  const graph = studio.compileLocal(studio.starterPatches[0].patch)
  const initial = studio.editorFromGraph(graph)
  const valid = studio.applyDraft(studio.setDraft(initial, 'A', '2*sin(x)*(1+w)'), 'A')
  assert.equal(valid.error, null)
  assert.equal(valid.state.B, initial.B)
  assert.deepEqual(studio.pendingOps(studio.setWtPos(valid.state, 'B', 0.42), graph), [
    { op: 'setWavetableFormula', osc: 'A', formula: '2*sin(x)*(1+w)' },
    { op: 'setWtPos', osc: 'B', value: 0.42 },
  ])
})

test('formula sampler preserves the relative levels of all 17 × 256 samples', () => {
  const formula = studio.compileFormula('2*sin(x)*(1+w)')
  assert.ok(formula.ok)
  assert.equal(formula.frames.length, 17)
  let maxError = 0
  for (let frame = 0; frame < 17; frame++) {
    assert.equal(formula.frames[frame].length, 256)
    for (let sample = 0; sample < 256; sample++) {
      const expected = Math.sin(2 * Math.PI * sample / 256) * (1 + frame / 16) / 2
      maxError = Math.max(maxError, Math.abs(expected - formula.frames[frame][sample]))
    }
  }
  assert.ok(maxError < 2e-15)
  for (const [input, pattern] of [['1/(w-1)', /zero/i], ['globalThis.alert(1)', /Unknown name/]]) {
    const result = studio.compileFormula(input)
    assert.ok(!result.ok)
    assert.match(studio.describeFormulaError(result.error), pattern)
  }
})

test('filename mapping handles accidentals, numeric MIDI, velocity layers and alternate takes', () => {
  assert.deepEqual(studio.fileZone('keys_Db4_v35_rr1.wav'), { root: 61, velocity: 35, file: 'keys_Db4_v35_rr1.wav' })
  assert.equal(studio.fileZone('take_C#4_mf_rr2.wav').root, 61)
  assert.equal(studio.fileZone('C-1.wav').root, 0)
  assert.equal(studio.fileZone('67.wav').root, 67)
  assert.equal(studio.fileZone('my-take.wav', 60).root, 60)
  for (const name of ['pad.wav', 'G#9.wav', 'keys_C4_v0.wav', 'keys_128.wav']) {
    assert.throws(() => studio.fileZone(name))
  }
  const zones = ['C4_pp', 'C4_mf_rr1', 'C4_mf_rr2', 'C4_f', 'G4_mf'].map(n => studio.fileZone(n + '.wav'))
  assert.deepEqual(studio.takesFor(zones, 62, 79), zones.slice(1, 3))
  assert.deepEqual(studio.takesFor(zones, 60, 119), [zones[3]])
  assert.deepEqual(studio.takesFor(zones, 66, 23), [zones[4]])
})

test('every factory zone resolves to a stereo FLAC with three dynamics at each of 12 roots', async () => {
  const dir = new URL('public/upright/', frontend)
  const zones = JSON.parse(await readFile(new URL('bank.json', dir), 'utf8'))
  assert.equal(zones.length, 47)
  assert.equal(new Set(zones.map(z => z.file)).size, zones.length)
  const keys = [...new Set(zones.map(z => z.root))]
  assert.equal(keys.length, 12)
  for (const key of keys) {
    assert.deepEqual([...new Set(zones.filter(z => z.root === key).map(z => z.velocity))], [38, 78, 116])
  }
  for (const zone of zones) {
    assert.match(zone.file, /^[CG][1-6]_(pp|mf|f)_RR[12]\.flac$/)
    const bytes = await readFile(new URL(zone.file, dir))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), zone.sha256)
    assert.equal(bytes.toString('ascii', 0, 4), 'fLaC')
    assert.equal(bytes.readUInt32BE(18) >>> 12, 32000)
    assert.equal((bytes[20] >> 1) & 7, 1)
    assert.ok(bytes.length > 30000)
  }
  const notes = studio.pianoPhrase()
  assert.ok(notes.every(n => n.duration > 0 && n.velocity >= 1 && n.velocity <= 127))
  assert.equal(new Set(notes.map(n => studio.takesFor(zones, n.midi, n.velocity)[0].velocity)).size, 3)
})

test('export writes stereo PCM16, the actual sample rate and a partial final block in order', async () => {
  const result = studio.wavBlob([Int16Array.of(123, -456, -1, 0), Int16Array.of(-32767, 32767)], 48000)
  const bytes = Buffer.from(await result.arrayBuffer())
  assert.equal(result.type, 'audio/wav')
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
  assert.equal(bytes.readUInt32LE(4), bytes.length - 8)
  assert.equal(bytes.readUInt32LE(24), 48000)
  assert.equal(bytes.readUInt16LE(22), 2)
  assert.equal(bytes.readUInt32LE(40), 12)
  assert.equal(bytes.readInt16LE(46), -456)
  assert.equal(bytes.readInt16LE(54), 32767)
  assert.throws(() => studio.wavBlob([], 48000))
})
