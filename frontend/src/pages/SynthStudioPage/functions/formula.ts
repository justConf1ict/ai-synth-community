/**
 * Offline mirror of the backend formula pipeline
 * (backend/src/main/scala/services/synth/utils/WaveFormulaParser.scala and FormulaSampler.scala).
 *
 * The grammar is a small allowlist: numbers, x, w, pi, + - * /, parentheses, sin and cos. A bounded
 * recursive-descent parser builds a tree that is evaluated by a switch over node kinds. Source text is
 * never handed to the JavaScript runtime. Messages keep the backend wording so that client and server
 * diagnostics read the same.
 */

export const formulaLimits = {
  version: 1,
  frameCount: 17,
  samplesPerFrame: 256,
  maxLength: 512,
  maxNodes: 64,
  maxDepth: 16,
  maxMagnitude: 1_000_000,
} as const

// Scala renders the Double limit as "1000000.0"; keep that text for identical diagnostics.
const magnitudeText = '1000000.0'

export type WaveExpr =
  | { kind: 'const'; value: number }
  | { kind: 'phase' }
  | { kind: 'frame' }
  | { kind: 'add' | 'subtract' | 'multiply' | 'divide'; left: WaveExpr; right: WaveExpr }
  | { kind: 'negate' | 'sin' | 'cos'; argument: WaveExpr }

export interface FormulaError {
  /** Backend-compatible text, for example "character 6: expected ')'". */
  message: string
  /** The message without its location prefix. */
  detail: string
  /** Zero-based character offset of a syntax error. */
  offset: number | null
  /** Zero-based frame and sample of an error found while baking the table. */
  frame: number | null
  sample: number | null
}

export type ParseResult = { ok: true; expr: WaveExpr } | { ok: false; error: FormulaError }
export type FormulaResult = { ok: true; frames: number[][] } | { ok: false; error: FormulaError }

class FormulaSyntaxError extends Error {
  readonly detail: string
  readonly at: number
  constructor(detail: string, at: number) {
    super(`character ${at + 1}: ${detail}`)
    this.detail = detail
    this.at = at
  }
}

class SampleError extends Error {}

const numberPattern = /(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/y
const letter = /\p{L}/u
const letterOrDigit = /[\p{L}\p{Nd}]/u
const controlSpace = /[\t\n\v\f\r\u001c-\u001f]/
const separatorSpace = /[\p{Zs}\p{Zl}\p{Zp}]/u

/** Mirrors java.lang.Character.isWhitespace for one UTF-16 unit (non-breaking spaces are excluded). */
function isWhitespace(ch: string) {
  const code = ch.charCodeAt(0)
  if (code === 0x00a0 || code === 0x2007 || code === 0x202f) return false
  return controlSpace.test(ch) || separatorSpace.test(ch)
}

class Parser {
  private offset = 0
  private nodes = 0
  private readonly source: string

  constructor(source: string) {
    this.source = source
  }

  read(): WaveExpr {
    const result = this.sum(0)
    this.skipSpace()
    if (this.offset !== this.source.length) this.fail('unexpected trailing input')
    return result
  }

  private fail(detail: string, at: number = this.offset): never {
    throw new FormulaSyntaxError(detail, at)
  }

  private node(value: WaveExpr): WaveExpr {
    this.nodes += 1
    if (this.nodes > formulaLimits.maxNodes) this.fail(`maximum ${formulaLimits.maxNodes} expression nodes`)
    return value
  }

  private skipSpace() {
    while (this.offset < this.source.length && isWhitespace(this.source[this.offset])) this.offset += 1
  }

  private take(ch: string): boolean {
    this.skipSpace()
    if (this.offset < this.source.length && this.source[this.offset] === ch) {
      this.offset += 1
      return true
    }
    return false
  }

  private sum(depth: number): WaveExpr {
    let result = this.product(depth)
    for (;;) {
      if (this.take('+')) result = this.node({ kind: 'add', left: result, right: this.product(depth) })
      else if (this.take('-')) result = this.node({ kind: 'subtract', left: result, right: this.product(depth) })
      else return result
    }
  }

  private product(depth: number): WaveExpr {
    let result = this.factor(depth)
    for (;;) {
      if (this.take('*')) result = this.node({ kind: 'multiply', left: result, right: this.factor(depth) })
      else if (this.take('/')) result = this.node({ kind: 'divide', left: result, right: this.factor(depth) })
      else return result
    }
  }

  private factor(depth: number): WaveExpr {
    this.skipSpace()
    if (depth > formulaLimits.maxDepth) this.fail(`maximum nesting depth ${formulaLimits.maxDepth}`)
    if (this.take('-')) return this.node({ kind: 'negate', argument: this.factor(depth + 1) })
    if (this.take('+')) return this.factor(depth + 1)
    if (this.take('(')) return this.group(depth)
    if (this.offset < this.source.length && letter.test(this.source[this.offset])) return this.identifier(depth)
    return this.literal()
  }

  private group(depth: number): WaveExpr {
    const inner = this.sum(depth + 1)
    if (!this.take(')')) this.fail("expected ')'")
    return inner
  }

  private identifier(depth: number): WaveExpr {
    const start = this.offset
    while (this.offset < this.source.length && letterOrDigit.test(this.source[this.offset])) this.offset += 1
    const name = this.source.slice(start, this.offset)
    switch (name) {
      case 'x':
        return this.node({ kind: 'phase' })
      case 'w':
        return this.node({ kind: 'frame' })
      case 'pi':
        return this.node({ kind: 'const', value: Math.PI })
      case 'sin':
      case 'cos': {
        if (!this.take('(')) this.fail(`expected '(' after ${name}`)
        const argument = this.group(depth)
        return this.node({ kind: name, argument })
      }
      default:
        return this.fail(`unknown name '${name}'; expected x, w, pi, sin or cos`, start)
    }
  }

  private literal(): WaveExpr {
    const start = this.offset
    numberPattern.lastIndex = start
    const match = numberPattern.exec(this.source)
    if (!match) return this.fail('expected a number, variable or parenthesized expression')
    this.offset = start + match[0].length
    const value = Number(match[0])
    if (!Number.isFinite(value) || value > formulaLimits.maxMagnitude) {
      return this.fail(`constant exceeds ${magnitudeText}`, start)
    }
    return this.node({ kind: 'const', value })
  }
}

function plainError(message: string): FormulaError {
  return { message, detail: message, offset: null, frame: null, sample: null }
}

export function parseFormula(source: string): ParseResult {
  if (typeof source !== 'string' || source.length > formulaLimits.maxLength) {
    return { ok: false, error: plainError(`expected a formula of at most ${formulaLimits.maxLength} characters`) }
  }
  try {
    return { ok: true, expr: new Parser(source).read() }
  } catch (error) {
    if (error instanceof FormulaSyntaxError) {
      return { ok: false, error: { message: error.message, detail: error.detail, offset: error.at, frame: null, sample: null } }
    }
    throw error
  }
}

function compute(expr: WaveExpr, x: number, w: number): number {
  switch (expr.kind) {
    case 'const':
      return expr.value
    case 'phase':
      return x
    case 'frame':
      return w
    case 'add':
      return evaluate(expr.left, x, w) + evaluate(expr.right, x, w)
    case 'subtract':
      return evaluate(expr.left, x, w) - evaluate(expr.right, x, w)
    case 'multiply':
      return evaluate(expr.left, x, w) * evaluate(expr.right, x, w)
    case 'divide': {
      const denominator = evaluate(expr.right, x, w)
      if (denominator === 0) throw new SampleError('division by zero')
      return evaluate(expr.left, x, w) / denominator
    }
    case 'negate':
      return -evaluate(expr.argument, x, w)
    case 'sin':
      return Math.sin(evaluate(expr.argument, x, w))
    case 'cos':
      return Math.cos(evaluate(expr.argument, x, w))
  }
}

function evaluate(expr: WaveExpr, x: number, w: number): number {
  const value = compute(expr, x, w)
  if (!Number.isFinite(value) || Math.abs(value) > formulaLimits.maxMagnitude) {
    throw new SampleError(`intermediate magnitude exceeds ${magnitudeText}`)
  }
  return value
}

/** Bakes 17 frames of 256 samples, scaling the whole table by one gain when its peak exceeds 1. */
export function sampleFormula(expr: WaveExpr): FormulaResult {
  const { frameCount, samplesPerFrame } = formulaLimits
  let frameIndex = 0
  let sampleIndex = 0
  let peak = 1
  try {
    const frames: number[][] = []
    for (let frame = 0; frame < frameCount; frame++) {
      frameIndex = frame
      const w = frame / (frameCount - 1)
      const samples = new Array<number>(samplesPerFrame)
      for (let sample = 0; sample < samplesPerFrame; sample++) {
        sampleIndex = sample
        const x = (2 * Math.PI * sample) / samplesPerFrame
        const value = evaluate(expr, x, w)
        peak = Math.max(peak, Math.abs(value))
        samples[sample] = value
      }
      frames.push(samples)
    }
    return { ok: true, frames: peak === 1 ? frames : frames.map(frame => frame.map(value => value / peak)) }
  } catch (error) {
    if (error instanceof SampleError) {
      const detail = error.message
      return {
        ok: false,
        error: { message: `frame ${frameIndex}, sample ${sampleIndex}: ${detail}`, detail, offset: null, frame: frameIndex, sample: sampleIndex },
      }
    }
    throw error
  }
}

const cache = new Map<string, FormulaResult>()
const cacheLimit = 32

/** Parses and bakes a formula. Results are shared and must be treated as read-only. */
export function compileFormula(source: string): FormulaResult {
  const cacheable = typeof source === 'string' && source.length <= formulaLimits.maxLength
  const hit = cacheable ? cache.get(source) : undefined
  if (hit) {
    cache.delete(source)
    cache.set(source, hit)
    return hit
  }
  const parsed = parseFormula(source)
  const result: FormulaResult = parsed.ok ? sampleFormula(parsed.expr) : parsed
  if (cacheable) {
    cache.set(source, result)
    if (cache.size > cacheLimit) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
  }
  return result
}

/** Reads a backend formula message ("character 6: …" or "frame 3, sample 10: …") back into its parts. */
export function formulaErrorFromMessage(message: string): FormulaError {
  const located = /^character (\d+): ([\s\S]*)$/.exec(message)
  if (located) return { message, detail: located[2], offset: Number(located[1]) - 1, frame: null, sample: null }
  const sampled = /^frame (\d+), sample (\d+): ([\s\S]*)$/.exec(message)
  if (sampled) return { message, detail: sampled[3], offset: null, frame: Number(sampled[1]), sample: Number(sampled[2]) }
  return plainError(message)
}

/** A plain-English sentence for a diagnostic. The raw backend message stays available on the error. */
export function describeFormulaError({ detail }: FormulaError): string {
  if (detail === "expected ')'") return 'Missing closing parenthesis.'
  const call = /^expected '\(' after (\w+)$/.exec(detail)
  if (call) return `${call[1]} needs parentheses, for example ${call[1]}(x).`
  const unknown = /^unknown name '([\s\S]*)'; expected/.exec(detail)
  if (unknown) return `Unknown name “${unknown[1]}”. Use x, w, pi, sin or cos.`
  if (detail === 'unexpected trailing input') return 'Unexpected input after a complete expression.'
  if (detail.startsWith('expected a number')) return 'Expected a number, x, w, pi or an expression in parentheses.'
  if (detail.endsWith('expression nodes')) return `Formula is too complex (at most ${formulaLimits.maxNodes} terms and operators).`
  if (detail.startsWith('maximum nesting depth')) return `Formula is nested too deeply (at most ${formulaLimits.maxDepth} levels).`
  if (detail.startsWith('constant exceeds')) return 'A number is too large (at most 1,000,000).'
  if (detail.startsWith('expected a formula of at most')) return `Formula is longer than ${formulaLimits.maxLength} characters.`
  if (detail === 'division by zero') return 'Division by zero while baking the table.'
  if (detail.startsWith('intermediate magnitude')) return 'A value grows beyond ±1,000,000 while baking the table.'
  return detail.charAt(0).toUpperCase() + detail.slice(1)
}

/** Character range to underline for a syntax error, or null when there is no source location. */
export function errorSpan(source: string, error: FormulaError): { start: number; end: number } | null {
  if (error.offset === null || source.length === 0) return null
  const at = Math.min(Math.max(error.offset, 0), source.length)
  if (error.detail === "expected ')'") {
    let depth = 0
    for (let i = at - 1; i >= 0; i--) {
      const ch = source[i]
      if (ch === ')') depth += 1
      else if (ch === '(') {
        if (depth === 0) {
          let start = i
          while (start > 0 && /[a-z]/i.test(source[start - 1])) start -= 1
          return { start, end: Math.max(at, i + 1) }
        }
        depth -= 1
      }
    }
  }
  if (at < source.length) {
    let end = at + 1
    if (letterOrDigit.test(source[at])) while (end < source.length && letterOrDigit.test(source[end])) end += 1
    return { start: at, end }
  }
  return { start: source.length - 1, end: source.length }
}
