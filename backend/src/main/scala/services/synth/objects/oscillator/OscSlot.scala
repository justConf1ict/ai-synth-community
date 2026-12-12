package services.synth.objects.oscillator

import io.circe.{Decoder, Encoder}

enum OscSlot(val wire: String):
  case A extends OscSlot("A")
  case B extends OscSlot("B")

object OscSlot:
  def fromString(raw: String): Either[String, OscSlot] =
    values.find(_.wire == raw).toRight(s"expected ${values.map(_.wire).mkString(" | ")}")

  given Encoder[OscSlot] = Encoder.encodeString.contramap(_.wire)
  given Decoder[OscSlot] = Decoder.decodeString.emap(fromString)
