package services.synth.objects.lfo

import io.circe.{Decoder, Encoder}

enum LfoSlot(val number: Int):
  case One extends LfoSlot(1)
  case Two extends LfoSlot(2)
  case Three extends LfoSlot(3)
  case Four extends LfoSlot(4)
  case Five extends LfoSlot(5)
  case Six extends LfoSlot(6)
  case Seven extends LfoSlot(7)
  case Eight extends LfoSlot(8)
  case Nine extends LfoSlot(9)
  case Ten extends LfoSlot(10)

  def wire: String = s"lfo$number"

object LfoSlot:
  val range = s"integer 1..${values.last.number}"
  def fromInt(value: Int): Either[String, LfoSlot] =
    values.find(_.number == value).toRight(s"expected $range")

  given Encoder[LfoSlot] = Encoder.encodeInt.contramap(_.number)
  given Decoder[LfoSlot] = Decoder.decodeJson.emap { json =>
    json.asNumber.flatMap(_.toInt).toRight(s"expected $range").flatMap(fromInt)
  }
