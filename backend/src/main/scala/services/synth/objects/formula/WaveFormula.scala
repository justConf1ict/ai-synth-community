package services.synth.objects.formula

import io.circe.{Decoder, Encoder}
import services.synth.utils.{FormulaSampler, WaveFormulaParser}

/** Only the source is persisted. The parsed tree and baked frames belong to this checked value. */
final case class WaveFormula private (source: String)(val expr: WaveExpr, val samples: Vector[Vector[Double]])

object WaveFormula:
  val version = 1
  val frameCount = 17
  val samplesPerFrame = 256
  val maxLength = 512
  val maxNodes = 64
  val maxDepth = 16
  val maxMagnitude = 1000000.0

  def parse(source: String): Either[String, WaveFormula] =
    for
      expr <- WaveFormulaParser.parse(source)
      samples <- FormulaSampler.render(expr)
    yield new WaveFormula(source)(expr, samples)

  given Encoder[WaveFormula] = Encoder.encodeString.contramap(_.source)
  given Decoder[WaveFormula] = Decoder.decodeString.emap(parse)
