package services.synth.objects.parameters

import io.circe.{Decoder, Encoder}
import services.synth.utils.RefinedNumberDecoder

opaque type LfoHz = Double

object LfoHz:
  val minimum: Double = 0.05
  val maximum: Double = 20
  val range: String = "0.05..20"
  val slow: LfoHz = 0.5

  def from(value: Double): Either[String, LfoHz] =
    Either.cond(value.isFinite && value >= minimum && value <= maximum, value, s"expected $range")

  extension (self: LfoHz) def value: Double = self

  given Encoder[LfoHz] = Encoder.encodeDouble.contramap(_.value)
  given Decoder[LfoHz] = RefinedNumberDecoder.bounded(minimum, maximum)(from)
