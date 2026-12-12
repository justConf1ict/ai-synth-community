package services.synth.objects.parameters

import io.circe.{Decoder, Encoder}
import services.synth.utils.RefinedNumberDecoder

opaque type CutoffHz = Double

object CutoffHz:
  val minimum: Double = 20
  val maximum: Double = 20000
  val range: String = "20..20000"
  val initial: CutoffHz = 1200.0

  def from(value: Double): Either[String, CutoffHz] =
    Either.cond(value.isFinite && value >= minimum && value <= maximum, value, s"expected $range")

  extension (self: CutoffHz) def value: Double = self

  given Encoder[CutoffHz] = Encoder.encodeDouble.contramap(_.value)
  given Decoder[CutoffHz] = RefinedNumberDecoder.bounded(minimum, maximum)(from)
