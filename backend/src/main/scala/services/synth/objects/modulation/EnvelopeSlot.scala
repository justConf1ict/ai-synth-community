package services.synth.objects.modulation

import io.circe.{Decoder, Encoder, KeyDecoder, KeyEncoder}

sealed trait EnvelopeSlot:
  def number: Int
  def wire: String = s"env$number"

object EnvelopeSlot:
  case object Amp extends EnvelopeSlot:
    val number = 1

  enum Mod(val number: Int) extends EnvelopeSlot:
    case Two extends Mod(2)
    case Three extends Mod(3)
    case Four extends Mod(4)

  object Mod:
    given KeyEncoder[Mod] = KeyEncoder.instance(_.wire)
    given KeyDecoder[Mod] = KeyDecoder.instance(name => values.find(_.wire == name))
    given Encoder[Mod] = Encoder.encodeInt.contramap(_.number)
    given Decoder[Mod] = Decoder[EnvelopeSlot].emap {
      case slot: Mod => Right(slot)
      case Amp => Left("ENV 1 is the fixed amplitude envelope; expected slot 2..4")
    }

  val all: List[EnvelopeSlot] = Amp :: Mod.values.toList

  given Encoder[EnvelopeSlot] = Encoder.encodeInt.contramap(_.number)
  given Decoder[EnvelopeSlot] = Decoder.decodeJson.emap { json =>
    val slot = json.asString match
      case Some("amp") => Some(Amp)
      case Some("mod") => Some(Mod.Two)
      case Some(name) => all.find(_.wire == name)
      case None => json.asNumber.flatMap(_.toInt).flatMap(number => all.find(_.number == number))
    slot.toRight("expected envelope slot 1..4")
  }
