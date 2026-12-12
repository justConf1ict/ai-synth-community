package services.synth.objects.parameters

import io.circe.{Decoder, Encoder}
import services.synth.utils.RefinedNumberDecoder

opaque type Bipolar = Double

object Bipolar:
  val minimum: Double = -1
  val maximum: Double = 1
  val range: String = "-1..1"
  val zero: Bipolar = 0.0

  def from(value: Double): Either[String, Bipolar] =
    Either.cond(value.isFinite && value >= minimum && value <= maximum, value, s"expected $range")

  extension (self: Bipolar) def value: Double = self

  given Encoder[Bipolar] = Encoder.encodeDouble.contramap(_.value)
  given Decoder[Bipolar] = RefinedNumberDecoder.bounded(minimum, maximum)(from)
