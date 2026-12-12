package services.synth.objects.oscillator

import io.circe.Encoder

enum FrameFormat(val wire: String):
  case SineHarmonics extends FrameFormat("sineHarmonics")
  case CycleSamples extends FrameFormat("cycleSamples")

object FrameFormat:
  given Encoder[FrameFormat] = Encoder.encodeString.contramap(_.wire)
