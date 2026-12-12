package services.synth.utils

import java.util.regex.Pattern
import scala.util.control.NoStackTrace
import services.synth.objects.formula.{WaveExpr, WaveFormula}
import services.synth.objects.formula.WaveExpr.*

/** Grammar: sum of products; factors are signed values, groups, or single-argument functions. */
private[synth] object WaveFormulaParser:
  private val number = Pattern.compile("""(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?""")
  private final class SyntaxError(message: String) extends RuntimeException(message) with NoStackTrace

  private[synth] def parse(source: String): Either[String, WaveExpr] =
    if source == null || source.length > WaveFormula.maxLength then
      Left(s"expected a formula of at most ${WaveFormula.maxLength} characters")
    else
      try Right(new Parser(source).read())
      catch case error: SyntaxError => Left(error.getMessage)

  private final class Parser(source: String):
    private var offset = 0
    private var nodes = 0

    private def fail(message: String, at: Int = offset): Nothing =
      throw new SyntaxError(s"character ${at + 1}: $message")

    private def node(value: WaveExpr): WaveExpr =
      nodes += 1
      if nodes > WaveFormula.maxNodes then fail(s"maximum ${WaveFormula.maxNodes} expression nodes")
      value

    private def skipSpace(): Unit =
      while offset < source.length && source.charAt(offset).isWhitespace do offset += 1

    private def take(ch: Char): Boolean =
      skipSpace()
      if offset < source.length && source.charAt(offset) == ch then
        offset += 1
        true
      else false

    def read(): WaveExpr =
      val result = sum(0)
      skipSpace()
      if offset != source.length then fail("unexpected trailing input")
      result

    private def sum(depth: Int): WaveExpr =
      var result = product(depth)
      var done = false
      while !done do
        if take('+') then result = node(Add(result, product(depth)))
        else if take('-') then result = node(Subtract(result, product(depth)))
        else done = true
      result

    private def product(depth: Int): WaveExpr =
      var result = factor(depth)
      var done = false
      while !done do
        if take('*') then result = node(Multiply(result, factor(depth)))
        else if take('/') then result = node(Divide(result, factor(depth)))
        else done = true
      result

    private def factor(depth: Int): WaveExpr =
      skipSpace()
      if depth > WaveFormula.maxDepth then fail(s"maximum nesting depth ${WaveFormula.maxDepth}")
      if take('-') then node(Negate(factor(depth + 1)))
      else if take('+') then factor(depth + 1)
      else if take('(') then group(depth)
      else if offset < source.length && source.charAt(offset).isLetter then identifier(depth)
      else literal()

    private def group(depth: Int): WaveExpr =
      val inner = sum(depth + 1)
      if !take(')') then fail("expected ')'")
      inner

    private def identifier(depth: Int): WaveExpr =
      val start = offset
      while offset < source.length && source.charAt(offset).isLetterOrDigit do offset += 1
      source.substring(start, offset) match
        case "x" => node(Phase)
        case "w" => node(FramePosition)
        case "pi" => node(Const(StrictMath.PI))
        case name @ ("sin" | "cos") =>
          if !take('(') then fail(s"expected '(' after $name")
          val argument = group(depth)
          node(if name == "sin" then Sin(argument) else Cos(argument))
        case name => fail(s"unknown name '$name'; expected x, w, pi, sin or cos", start)

    private def literal(): WaveExpr =
      val start = offset
      val matcher = number.matcher(source).region(start, source.length)
      if !matcher.lookingAt() then fail("expected a number, variable or parenthesized expression")
      offset = matcher.end()
      val value = java.lang.Double.parseDouble(matcher.group())
      if !value.isFinite || value > WaveFormula.maxMagnitude then
        fail(s"constant exceeds ${WaveFormula.maxMagnitude}", start)
      node(Const(value))
