package services.synth.objects.parameters

import io.circe.{Decoder, Encoder}
import services.synth.utils.RefinedNumberDecoder

opaque type Normalized = Double

object Normalized:
  val minimum: Double = 0
  val maximum: Double = 1
  val range: String = "0..1"
  val zero: Normalized = 0.0
  val half: Normalized = 0.5

  def from(value: Double): Either[String, Normalized] =
    Either.cond(value.isFinite && value >= minimum && value <= maximum, value, s"expected $range")

  extension (self: Normalized) def value: Double = self

  given Encoder[Normalized] = Encoder.encodeDouble.contramap(_.value)
  given Decoder[Normalized] = RefinedNumberDecoder.bounded(minimum, maximum)(from)
