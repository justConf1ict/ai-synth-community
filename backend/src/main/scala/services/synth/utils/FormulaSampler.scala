package services.synth.utils

import scala.util.control.NoStackTrace
import services.synth.objects.formula.{WaveExpr, WaveFormula}
import services.synth.objects.formula.WaveExpr.*

private[synth] object FormulaSampler:
  private final class SampleError(message: String) extends RuntimeException(message) with NoStackTrace

  private def evaluate(expr: WaveExpr, x: Double, w: Double): Double =
    def at(child: WaveExpr): Double = evaluate(child, x, w)
    val value = expr match
      case Const(value)    => value
      case Phase           => x
      case FramePosition   => w
      case Add(a, b)       => at(a) + at(b)
      case Subtract(a, b)  => at(a) - at(b)
      case Multiply(a, b)  => at(a) * at(b)
      case Divide(a, b)    =>
        val denominator = at(b)
        if denominator == 0.0 then throw new SampleError("division by zero")
        at(a) / denominator
      case Negate(value) => -at(value)
      case Sin(value)    => StrictMath.sin(at(value))
      case Cos(value)    => StrictMath.cos(at(value))
    if !value.isFinite || math.abs(value) > WaveFormula.maxMagnitude then
      throw new SampleError(s"intermediate magnitude exceeds ${WaveFormula.maxMagnitude}")
    value

  private[synth] def render(expr: WaveExpr): Either[String, Vector[Vector[Double]]] =
    var frameIndex = 0
    var sampleIndex = 0
    var peak = 1.0
    try
      val frames = Vector.tabulate(WaveFormula.frameCount) { frame =>
        frameIndex = frame
        val w = frame.toDouble / (WaveFormula.frameCount - 1)
        Vector.tabulate(WaveFormula.samplesPerFrame) { sample =>
          sampleIndex = sample
          val x = 2.0 * StrictMath.PI * sample / WaveFormula.samplesPerFrame
          val value = evaluate(expr, x, w)
          peak = math.max(peak, math.abs(value))
          value
        }
      }
      // Use one gain for the whole table so relative frame levels survive a position sweep.
      Right(if peak == 1.0 then frames else frames.map(_.map(_ / peak)))
    catch case error: SampleError => Left(s"frame $frameIndex, sample $sampleIndex: ${error.getMessage}")
