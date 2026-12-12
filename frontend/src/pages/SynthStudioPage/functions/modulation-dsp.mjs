const TAU = 2 * Math.PI
const CYCLE = 256
const POOL = 16
const MAX_HELD = 8
const MASTER = 0.5
const TARGETS = { phaseFmA: 0, phaseFmB: 1, panA: 2, panB: 3, wtPosA: 4, wtPosB: 5, cutoff: 6, volume: 7 }
const SHAPES = { sine: 0, triangle: 1, square: 2, saw: 3 }
const DEFAULT_AMP = { attackSeconds: 0.005, holdSeconds: 0, decaySeconds: 0, sustain: 1, releaseSeconds: 0.1 }

const num = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? x : d)
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x)
const tableKey = (id) => (typeof id === 'string' ? id : id && typeof id === 'object' ? `formula:${id.formula}` : '')

function sineCycle(harmonics) {
  const t = new Float32Array(CYCLE + 1)
  for (let k = 0; k < harmonics.length; k++) {
    const a = num(harmonics[k], 0)
    if (a === 0) continue
    for (let i = 0; i < CYCLE; i++) t[i] += a * Math.sin((TAU * (k + 1) * i) / CYCLE)
  }
  t[CYCLE] = t[0]
  return t
}

function sampleCycle(samples, n) {
  const t = new Float32Array(n + 1), len = samples.length
  for (let i = 0; i < n; i++) {
    const x = (i * len) / n, i0 = Math.floor(x), f = x - i0
    const a = num(samples[i0 % len], 0), b = num(samples[(i0 + 1) % len], 0)
    t[i] = a + (b - a) * f
  }
  t[n] = t[0]
  return t
}

function compileTable(w) {
  const frames = Array.isArray(w && w.frames) ? w.frames.filter((f) => Array.isArray(f) && f.length > 0) : []
  if (!frames.length) return null
  if (w.format === 'cycleSamples') {
    const n = Math.max(2, frames[0].length)
    return { n, frames: frames.map((f) => sampleCycle(f, n)) }
  }
  return { n: CYCLE, frames: frames.map(sineCycle) }
}

function compileAdsr(e, sr) {
  if (!e) return null
  return {
    a: Math.max(0, num(e.attackSeconds, 0)) * sr,
    h: Math.max(0, num(e.holdSeconds, 0)) * sr,
    d: Math.max(0, num(e.decaySeconds, 0)) * sr,
    s: clamp(num(e.sustain, 1), 0, 1),
    r: Math.max(1, Math.max(0, num(e.releaseSeconds, 0)) * sr),
  }
}

function heldLevel(e, age) {
  if (age < e.a) return age / e.a
  age -= e.a
  if (age < e.h) return 1
  age -= e.h
  if (age < e.d) return 1 - ((1 - e.s) * age) / e.d
  return e.s
}

function compileLfo(l) {
  const c = { rate: Math.max(0, num(l.rateHz, 1)), loop: l.mode !== 'oneShot', code: 0, xs: null, ys: null }
  if (l.shape && typeof l.shape === 'object') {
    const pts = (Array.isArray(l.shape.points) ? l.shape.points : [])
      .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
      .slice()
      .sort((p, q) => p.x - q.x)
    c.code = 4
    c.xs = Float64Array.from(pts, (p) => p.x)
    c.ys = Float64Array.from(pts, (p) => clamp(p.y, 0, 1))
  } else c.code = SHAPES[l.shape] ?? 0
  return c
}

function readTable(t, phase, wt) {
  const n = t.n, fr = t.frames, last = fr.length - 1
  const x = (phase - Math.floor(phase)) * n
  let i = x | 0
  const f = x - i
  if (i >= n) i -= n
  const fp = wt * last, j = Math.floor(fp), jf = fp - j
  const a = fr[j], A = a[i] + (a[i + 1] - a[i]) * f
  if (jf === 0 || j >= last) return A
  const b = fr[j + 1], B = b[i] + (b[i + 1] - b[i]) * f
  return A + (B - A) * jf
}

export function createRenderer(graph, sampleRate) {
  const sr = num(sampleRate, 0) > 0 ? sampleRate : 48000
  const maxCut = Math.min(20000, 0.45 * sr)
  const lfoU = new Float64Array(10), lfoB = new Float64Array(10)
  const envL = new Float64Array(5), ctrl = new Float64Array(8)
  let g = null, tables = null, tableSrc = null, serial = 0
  const voices = []
  for (let i = 0; i < POOL; i++) {
    voices.push({ active: false, held: false, id: null, midi: 60, serial: 0, age: 0, relAge: 0, relLen: 1, relLevel: 0,
      modRel: new Float64Array(5), phase: new Float64Array(2), inc: new Float64Array(2), raw: new Float64Array(2),
      z: new Float64Array(4), ctr: 0, b0: 0, b1: 0, b2: 0, a1: 0, a2: 0 })
  }

  function evalLfo(c, seconds, k) {
    let p = seconds * c.rate
    p = c.loop ? p - Math.floor(p) : Math.min(p, 1)
    if (c.code === 4) {
      const xs = c.xs, ys = c.ys, n = xs.length
      let u = n ? ys[n - 1] : 0.5
      if (n && p <= xs[0]) u = ys[0]
      else for (let j = 1; j < n; j++) if (p <= xs[j]) {
        const x0 = xs[j - 1], dx = xs[j] - x0
        u = dx > 0 ? ys[j - 1] + ((ys[j] - ys[j - 1]) * (p - x0)) / dx : ys[j]
        break
      }
      lfoU[k] = u; lfoB[k] = 2 * u - 1
      return
    }
    const b = c.code === 0 ? Math.sin(TAU * p) : c.code === 1 ? (p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4)
      : c.code === 2 ? (p < 0.5 ? 1 : -1) : 2 * p - 1
    lfoB[k] = b; lfoU[k] = 0.5 * b + 0.5
  }

  function setInc(v) {
    for (let s = 0; s < 2; s++) v.inc[s] = (440 * Math.pow(2, (v.midi + g.oscs[s].pitch - 69) / 12)) / sr
  }

  function setFilter(v, hz, q) {
    const w = (TAU * clamp(hz, 20, maxCut)) / sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al
    v.b0 = (1 - cs) / 2 / a0; v.b1 = (1 - cs) / a0; v.b2 = v.b0; v.a1 = (-2 * cs) / a0; v.a2 = (1 - al) / a0
  }

  function compile(graph) {
    const src = graph || {}
    if (!tables || src.wavetables !== tableSrc) {
      tableSrc = src.wavetables
      tables = new Map()
      for (const w of Array.isArray(tableSrc) ? tableSrc : []) { const t = compileTable(w); if (t) tables.set(tableKey(w.id), t) }
    }
    const fallback = tables.values().next().value || { n: CYCLE, frames: [sineCycle([1])] }
    const oscs = [src.oscA, src.oscB].map((o = {}) => ({ table: tables.get(tableKey(o.wavetable)) || fallback,
      wtPos: clamp(num(o.wtPos, 0), 0, 1), level: num(o.level, 0), pan: clamp(num(o.pan, 0), -1, 1), pitch: num(o.pitch, 0) }))
    const order = []
    for (const s of [...(Array.isArray(src.oscillatorOrder) ? src.oscillatorOrder : []), 'A', 'B']) {
      const i = s === 'A' ? 0 : s === 'B' ? 1 : -1
      if (i >= 0 && !order.includes(i)) order.push(i)
    }
    const envs = [null, null, null, null, null]
    for (let e = 2; e <= 4; e++) envs[e] = compileAdsr((src.modEnvelopes || {})[`env${e}`], sr)
    const lfoList = Array.isArray(src.lfos) ? src.lfos : []
    const lfos = [], lfoIndex = new Map(), envUsed = [], ctrlRoutes = [], fmRoutes = [[], []]
    for (const r of Array.isArray(src.routes) ? src.routes : []) {
      if (!r || r.enabled === false) continue
      const depth = num(r.depth, 0), target = TARGETS[r.target], s = String(r.source)
      if (!depth || target === undefined) continue
      if (s === 'oscA' || s === 'oscB') { if (target < 2) fmRoutes[target].push({ src: s === 'oscA' ? 0 : 1, depth }); continue }
      let m = /^lfo(\d+)$/.exec(s)
      if (m) {
        const slot = Number(m[1])
        if (!lfoIndex.has(slot)) {
          const l = lfoList.find((x) => x && x.slot === slot)
          if (!l) continue
          lfoIndex.set(slot, lfos.length); lfos.push(compileLfo(l))
        }
        ctrlRoutes.push({ kind: 0, idx: lfoIndex.get(slot), target, depth })
        continue
      }
      m = /^env([234])$/.exec(s)
      if (m && envs[+m[1]]) { const e = +m[1]; if (!envUsed.includes(e)) envUsed.push(e); ctrlRoutes.push({ kind: 1, idx: e, target, depth }) }
    }
    g = { oscs, order, lfos, envs, envUsed, ctrlRoutes, fmRoutes,
      amp: compileAdsr(src.amplitudeEnvelope || DEFAULT_AMP, sr),
      cutoff: Math.max(20, num(src.cutoffHz, 20000)), q: 1 + 17 * clamp(num(src.resonance, 0), 0, 1),
      fmScale: num(src.fmDepthRadiansAtFullScale, TAU) / TAU, oct: num(src.cutoffDepthOctavesAtFullScale, 4) }
    for (const v of voices) if (v.active) setInc(v)
  }

  function release(v, fade) {
    const sec = num(fade, NaN)
    v.relLevel = heldLevel(g.amp, v.age)
    for (let e = 2; e <= 4; e++) v.modRel[e] = g.envs[e] ? heldLevel(g.envs[e], v.age) : 0
    v.relLen = sec >= 0 ? Math.max(1, sec * sr) : g.amp.r
    v.relAge = 0; v.held = false
  }

  compile(graph)

  return {
    noteOn(id, midi, velocity = 100) {
      for (const v of voices) if (v.active && v.held && v.id === id) release(v, 0.005)
      let heldCount = 0, oldest = null
      for (const v of voices) if (v.active && v.held) { heldCount++; if (!oldest || v.serial < oldest.serial) oldest = v }
      if (heldCount >= MAX_HELD) release(oldest, 0.01)
      let v = voices.find((x) => !x.active)
      if (!v) {
        let best = Infinity
        for (const x of voices) if (!x.held) { const lvl = x.relLevel * (1 - x.relAge / x.relLen); if (lvl < best) { best = lvl; v = x } }
      }
      v.active = true; v.held = true; v.id = id; v.midi = num(midi, 60); v.serial = ++serial
      v.age = 0; v.relAge = 0; v.ctr = 0
      v.strike = clamp(num(velocity, 100), 1, 127) / 100
      v.phase.fill(0); v.raw.fill(0); v.z.fill(0); v.modRel.fill(0)
      setInc(v)
    },
    noteOff(id, fadeSeconds) {
      for (const v of voices) if (v.active && v.held && v.id === id) release(v, fadeSeconds)
    },
    allOff() {
      for (const v of voices) if (v.active && v.held) release(v)
    },
    update(graph) {
      compile(graph)
    },
    render(left, right) {
      const n = left.length
      left.fill(0); right.fill(0)
      const { oscs, order, lfos, envs, envUsed, ctrlRoutes, fmRoutes, amp, q, fmScale, oct, cutoff } = g
      for (const v of voices) {
        if (!v.active) continue
        for (let i = 0; i < n; i++) {
          let level
          if (v.held) level = heldLevel(amp, v.age)
          else {
            if (v.relAge >= v.relLen) { v.active = false; break }
            level = v.relLevel * (1 - v.relAge / v.relLen)
          }
          const seconds = v.age / sr
          for (let k = 0; k < lfos.length; k++) evalLfo(lfos[k], seconds, k)
          for (let k = 0; k < envUsed.length; k++) {
            const e = envUsed[k], en = envs[e]
            envL[e] = v.held ? heldLevel(en, v.age) : Math.max(0, v.modRel[e] * (1 - v.relAge / en.r))
          }
          ctrl.fill(0)
          let vol = 1
          for (let k = 0; k < ctrlRoutes.length; k++) {
            const r = ctrlRoutes[k], d = r.depth
            if (r.target === 7) {
              const u = r.kind === 0 ? lfoU[r.idx] : envL[r.idx], ad = Math.abs(d)
              vol *= 1 - ad + ad * (d >= 0 ? u : 1 - u)
            } else ctrl[r.target] += d * (r.kind === 0 ? lfoB[r.idx] : envL[r.idx])
          }
          if ((v.ctr++ & 15) === 0) setFilter(v, cutoff * Math.pow(2, ctrl[6] * oct), q)
          let l = 0, rr = 0
          for (let o = 0; o < order.length; o++) {
            const s = order[o], osc = oscs[s], fm = fmRoutes[s]
            let off = ctrl[s] * fmScale
            for (let k = 0; k < fm.length; k++) off += v.raw[fm[k].src] * fm[k].depth * fmScale
            const raw = readTable(osc.table, v.phase[s] + off, clamp(osc.wtPos + ctrl[4 + s], 0, 1))
            v.raw[s] = raw
            const ang = ((clamp(osc.pan + ctrl[2 + s], -1, 1) + 1) * Math.PI) / 4, x = raw * osc.level
            l += x * Math.cos(ang); rr += x * Math.sin(ang)
            const p = v.phase[s] + v.inc[s]
            v.phase[s] = p - Math.floor(p)
          }
          const z = v.z, gain = level * v.strike * vol * MASTER
          let y = v.b0 * l + z[0]
          z[0] = v.b1 * l - v.a1 * y + z[1]; z[1] = v.b2 * l - v.a2 * y
          left[i] += y * gain
          y = v.b0 * rr + z[2]
          z[2] = v.b1 * rr - v.a1 * y + z[3]; z[3] = v.b2 * rr - v.a2 * y
          right[i] += y * gain
          v.age++
          if (!v.held) v.relAge++
        }
      }
    },
  }
}
