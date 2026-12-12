package services.synth

import io.circe.Json
import io.circe.syntax.*
import munit.FunSuite
import services.synth.objects.formula.{WaveExpr, WaveFormula}
import services.synth.objects.formula.WaveExpr.*

class FormulaSuite extends FunSuite:
  private def formula(source: String): WaveFormula =
    WaveFormula.parse(source).fold(message => fail(message), identity)

  test("precedence, left associativity, groups and unary signs have explicit AST nodes") {
    assertEquals(formula(" -x - w/2*3 + cos(pi) ").expr,
      Add(Subtract(Negate(Phase), Multiply(Divide(FramePosition, Const(2)), Const(3))), Cos(Const(StrictMath.PI))))
    assertEquals(formula("+(x + .5e-1) * sin(w)").expr,
      Multiply(Add(Phase, Const(0.05)), Sin(FramePosition)))
  }

  test("the Bass formula starts with a sine, adds harmonics and regenerates from its saved source") {
    val source = "0.6*sin(x)+0.4*sin(x+4*w*sin(7*x))"
    val bass = formula(source)
    val frames = bass.samples
    assertEquals(frames.size, 17)
    assert(frames.forall(_.size == 256))
    val tau = 2 * StrictMath.PI
    frames.head.zipWithIndex.foreach { (actual, i) =>
      assertEqualsDouble(actual, StrictMath.sin(tau * i / 256), 1e-12)
    }
    assert(frames.last.zip(frames.head).exists((a, b) => math.abs(a - b) > 0.3))
    val index = 8
    val x = tau * index / 256
    assertEqualsDouble(frames(8)(index), 0.6 * math.sin(x) + 0.4 * math.sin(x + 2 * math.sin(7 * x)), 1e-12)
    assertEquals(bass.asJson, Json.fromString(source))
    assertEquals(bass.asJson.as[WaveFormula].toOption.get.samples, frames)
  }

  test("phase includes zero, omits the repeated endpoint and preserves arbitrary cosine phase") {
    val wave = formula("0.3*cos(x)").samples.head
    assertEqualsDouble(wave.head, 0.3, 1e-12)
    assertEqualsDouble(wave(64), 0.0, 1e-12)
    assertEqualsDouble(wave.last, 0.3 * math.cos(2 * math.Pi * 255 / 256), 1e-12)
  }

  test("normalization uses one table-wide peak and preserves quieter frames") {
    val frames = formula("(1+w)*cos(x)").samples
    assertEqualsDouble(frames.head.head, 0.5, 1e-12)
    assertEqualsDouble(frames(8).head, 0.75, 1e-12)
    assertEqualsDouble(frames.last.head, 1.0, 1e-12)
    assertEqualsDouble(formula("0.125").samples.head.head, 0.125, 1e-12)
  }

  test("unknown names, missing delimiters, trailing input and excessive work report diagnostics") {
    for bad <- List("", "sin(x", "cos()", "sin x", "x y", "w = 1", "sin(x);foo()", "System.exit(0)", "1e999") do
      assert(WaveFormula.parse(bad).left.toOption.exists(_.contains("character")), bad)
    assert(WaveFormula.parse("(" * 18 + "x" + ")" * 18).left.toOption.exists(_.contains("depth")))
    assert(WaveFormula.parse(List.fill(40)("x").mkString("+")).left.toOption.exists(_.contains("nodes")))
    assert(WaveFormula.parse("x" * 513).isLeft)
    assert(Json.fromInt(42).as[WaveFormula].isLeft)
  }

  test("sampling failures identify the zero-based frame and sample and stop the batch") {
    assertEquals(WaveFormula.parse("1/(w-0.5)").left.toOption, Some("frame 8, sample 0: division by zero"))
    assert(WaveFormula.parse("sin(1/(1/x))").left.toOption.exists(_.contains("frame 0, sample 0")))
    assert(WaveFormula.parse("1000000*(1+w)").left.toOption.exists(_.contains("frame 1, sample 0")))
  }
