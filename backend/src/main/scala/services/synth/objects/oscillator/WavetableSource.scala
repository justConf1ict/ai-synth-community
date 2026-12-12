package services.synth.objects.oscillator

import io.circe.{Decoder, DecodingFailure, Encoder, Json}
import io.circe.syntax.*
import services.synth.objects.formula.WaveFormula

enum WavetableSource:
  case Builtin(id: WavetableId)
  case Formula(value: WaveFormula)

object WavetableSource:
  given Encoder[WavetableSource] = Encoder.instance {
    case Builtin(id) => id.asJson
    case Formula(value) => Json.obj("version" -> WaveFormula.version.asJson, "formula" -> value.source.asJson)
  }

  given Decoder[WavetableSource] = Decoder.instance { cursor =>
    if cursor.value.isString then cursor.as[WavetableId].map(Builtin(_))
    else for
      version <- cursor.get[Int]("version")
      _ <- Either.cond(version == WaveFormula.version, (),
        DecodingFailure("unsupported wavetable formula version", cursor.downField("version").history))
      formula <- cursor.get[WaveFormula]("formula")
    yield Formula(formula)
  }
