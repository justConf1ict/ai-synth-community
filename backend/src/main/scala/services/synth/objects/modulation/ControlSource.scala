package services.synth.objects.modulation

import io.circe.{Decoder, Encoder}
import services.synth.objects.lfo.LfoSlot

enum ControlSource(val wire: String):
  case Lfo(slot: LfoSlot) extends ControlSource(slot.wire)
  case ModEnvelope(slot: EnvelopeSlot.Mod) extends ControlSource(slot.wire)

object ControlSource:
  val all: List[ControlSource] =
    LfoSlot.values.toList.map(Lfo(_)) ++ EnvelopeSlot.Mod.values.toList.map(ModEnvelope(_))

  def fromString(raw: String): Either[String, ControlSource] =
    if raw == "lfo" then Right(Lfo(LfoSlot.One))
    else all.find(_.wire == raw).toRight(s"expected ${all.map(_.wire).mkString(" | ")}")

  given Encoder[ControlSource] = Encoder.encodeString.contramap(_.wire)
  given Decoder[ControlSource] = Decoder.decodeString.emap(fromString)
