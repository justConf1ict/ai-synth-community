package services.synth.objects.compilation

import io.circe.{Decoder, DecodingFailure, Encoder, Json}
import io.circe.syntax.*
import services.synth.objects.oscillator.OscSlot

enum SynthDiagnostic:
  case InvalidField(opIndex: Option[Int], field: String, expected: String, actual: Json)
  case AudioRateRouteForbidden(opIndex: Option[Int], source: String, target: String)
  case SelfFmRoutingError(opIndex: Option[Int], osc: OscSlot)
  case ModulationCycleDetected(opIndex: Option[Int], cyclePath: List[String])

object SynthDiagnostic:
  given Encoder[SynthDiagnostic] = Encoder.instance {
    case InvalidField(index, field, expected, actual) =>
      Json.obj("code" -> "InvalidField".asJson, "opIndex" -> index.asJson, "field" -> field.asJson,
        "expected" -> expected.asJson, "actual" -> actual)
    case AudioRateRouteForbidden(index, source, target) =>
      Json.obj("code" -> "AudioRateRouteForbidden".asJson, "opIndex" -> index.asJson, "field" -> "target".asJson,
        "source" -> source.asJson, "target" -> target.asJson,
        "expected" -> "phaseFmA | phaseFmB for oscillator audio".asJson)
    case SelfFmRoutingError(index, osc) =>
      Json.obj("code" -> "SelfFmRoutingError".asJson, "opIndex" -> index.asJson, "field" -> "target".asJson,
        "osc" -> osc.asJson, "expected" -> "phase input of the other oscillator".asJson)
    case ModulationCycleDetected(index, path) =>
      Json.obj("code" -> "ModulationCycleDetected".asJson, "opIndex" -> index.asJson, "field" -> "target".asJson,
        "cyclePath" -> path.asJson, "expected" -> "acyclic oscillator modulation".asJson)
  }

  given Decoder[SynthDiagnostic] = Decoder.instance { cursor =>
    for
      code <- cursor.get[String]("code")
      index <- cursor.get[Option[Int]]("opIndex")
      diagnostic <- code match
        case "InvalidField" =>
          for
            field <- cursor.get[String]("field")
            expected <- cursor.get[String]("expected")
            actual <- cursor.get[Json]("actual")
          yield InvalidField(index, field, expected, actual)
        case "AudioRateRouteForbidden" =>
          for
            source <- cursor.get[String]("source")
            target <- cursor.get[String]("target")
          yield AudioRateRouteForbidden(index, source, target)
        case "SelfFmRoutingError" => cursor.get[OscSlot]("osc").map(SelfFmRoutingError(index, _))
        case "ModulationCycleDetected" => cursor.get[List[String]]("cyclePath").map(ModulationCycleDetected(index, _))
        case _ => Left(DecodingFailure("unknown diagnostic code", cursor.history))
    yield diagnostic
  }
