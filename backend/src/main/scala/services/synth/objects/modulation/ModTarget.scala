package services.synth.objects.modulation

import io.circe.{Decoder, Encoder}
import services.synth.objects.oscillator.OscSlot

sealed trait ModTarget:
  def wire: String

object ModTarget:
  final case class PhaseFm(osc: OscSlot) extends ModTarget:
    def wire: String = "phaseFm" + osc.wire
  final case class Pan(osc: OscSlot) extends ModTarget:
    def wire: String = "pan" + osc.wire
  final case class WtPos(osc: OscSlot) extends ModTarget:
    def wire: String = "wtPos" + osc.wire
  case object Cutoff extends ModTarget:
    val wire = "cutoff"
  case object Volume extends ModTarget:
    val wire = "volume"

  val all: List[ModTarget] =
    val slots = OscSlot.values.toList
    slots.map(Pan(_)) ++ slots.map(WtPos(_)) ++ List(Cutoff, Volume) ++ slots.map(PhaseFm(_))

  def fromString(raw: String): Either[String, ModTarget] =
    all.find(_.wire == raw).toRight(s"expected ${all.map(_.wire).mkString(" | ")}")

  given Encoder[ModTarget] = Encoder.encodeString.contramap(_.wire)
  given Decoder[ModTarget] = Decoder.decodeString.emap(fromString)
