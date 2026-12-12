package services.synth.objects.lfo

import io.circe.{Decoder, Encoder}

enum LfoMode(val wire: String):
  case Loop extends LfoMode("loop")
  case OneShot extends LfoMode("oneShot")

object LfoMode:
  def fromString(value: String): Either[String, LfoMode] =
    values.find(_.wire == value).toRight("expected loop | oneShot")

  given Encoder[LfoMode] = Encoder.encodeString.contramap(_.wire)
  given Decoder[LfoMode] = Decoder.decodeString.emap(fromString)
