package services.synth.objects.lfo

import io.circe.Codec
import io.circe.generic.semiauto.deriveCodec
import services.synth.objects.parameters.Normalized

/** Fraction of a cycle and unipolar height at that position. */
final case class CurvePoint(x: Normalized, y: Normalized)

object CurvePoint:
  given Codec.AsObject[CurvePoint] = deriveCodec
