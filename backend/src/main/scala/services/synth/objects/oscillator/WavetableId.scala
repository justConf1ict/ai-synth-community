package services.synth.objects.oscillator

import io.circe.{Decoder, Encoder}

enum WavetableId(val wire: String):
  case Basic extends WavetableId("basic")
  case Reed extends WavetableId("reed")

object WavetableId:
  def fromString(raw: String): Either[String, WavetableId] =
    values.find(_.wire == raw).toRight(s"expected ${values.map(_.wire).mkString(" | ")}")

  given Encoder[WavetableId] = Encoder.encodeString.contramap(_.wire)
  given Decoder[WavetableId] = Decoder.decodeString.emap(fromString)
