package services.synth.objects.lfo

import io.circe.Codec
import io.circe.generic.semiauto.deriveCodec
import services.synth.objects.parameters.LfoHz

final case class Lfo(slot: LfoSlot, rateHz: LfoHz, shape: LfoShape, mode: LfoMode)

object Lfo:
  given Codec.AsObject[Lfo] = deriveCodec
  def defaultFor(slot: LfoSlot): Lfo = Lfo(slot, LfoHz.slow, LfoShape.Sine, LfoMode.Loop)
  val default = defaultFor(LfoSlot.One)
