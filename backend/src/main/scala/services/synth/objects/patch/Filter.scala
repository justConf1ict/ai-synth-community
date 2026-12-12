package services.synth.objects.patch

import io.circe.Codec
import io.circe.generic.semiauto.deriveCodec
import services.synth.objects.parameters.{CutoffHz, Normalized}

/** Resonance is a normalized control; zero preserves the original low-pass response. */
final case class Filter(cutoffHz: CutoffHz, resonance: Normalized)

object Filter:
  given Codec.AsObject[Filter] = deriveCodec
  val default = Filter(CutoffHz.initial, Normalized.zero)
