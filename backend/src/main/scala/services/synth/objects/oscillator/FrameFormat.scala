package services.synth.objects.oscillator

import io.circe.{Decoder, Encoder}

enum FrameFormat(val wire: String):
  case SineHarmonics extends FrameFormat("sineHarmonics")
  case CycleSamples extends FrameFormat("cycleSamples")

object FrameFormat:
  def fromString(value: String): Either[String, FrameFormat] =
    values.find(_.wire == value).toRight(s"Unknown wavetable frame format: $value")
  given Encoder[FrameFormat] = Encoder.encodeString.contramap(_.wire)
  given Decoder[FrameFormat] = Decoder.decodeString.emap(fromString)
