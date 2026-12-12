package services.synth.objects.oscillator

import io.circe.Codec
import io.circe.generic.semiauto.deriveCodec
import services.synth.objects.parameters.{Bipolar, Normalized, Semitones}

final case class Oscillator(
  wavetable: WavetableSource,
  wtPos: Normalized,
  level: Normalized,
  pan: Bipolar,
  pitch: Semitones = Semitones.zero
)

object Oscillator:
  given Codec.AsObject[Oscillator] = deriveCodec
