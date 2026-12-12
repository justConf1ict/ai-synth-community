package services.synth.objects.parameters

import io.circe.{Decoder, Encoder}

opaque type Semitones = Int

object Semitones:
  val range = "-48..48 whole semitones"
  val zero: Semitones = 0

  def from(value: Int): Either[String, Semitones] =
    Either.cond(value >= -48 && value <= 48, value, s"expected $range")

  extension (pitch: Semitones) def value: Int = pitch

  given Encoder[Semitones] = Encoder.encodeInt
  given Decoder[Semitones] = Decoder.decodeJson.emap { json =>
    json.asNumber.flatMap(_.toInt).toRight(s"expected $range").flatMap(from)
  }
