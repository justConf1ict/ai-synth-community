package services.synth.objects.parameters

import io.circe.{Decoder, Encoder}
import services.synth.utils.RefinedNumberDecoder

opaque type Seconds = Double

object Seconds:
  val minimum = 0.0
  val maximum = 60.0
  val range = "0..60 seconds"
  val zero: Seconds = 0.0
  val defaultAttack: Seconds = 0.01
  val defaultDecay: Seconds = 0.14
  val defaultRelease: Seconds = 0.18

  def from(value: Double): Either[String, Seconds] =
    Either.cond(value.isFinite && value >= minimum && value <= maximum, value, s"expected $range")

  extension (duration: Seconds) def value: Double = duration

  given Encoder[Seconds] = Encoder.encodeDouble
  given Decoder[Seconds] = RefinedNumberDecoder.bounded(minimum, maximum)(from)
