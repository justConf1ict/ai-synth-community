package services.synth.objects.apiTypes

import io.circe.{Decoder, DecodingFailure, Encoder, Json}
import io.circe.syntax.*
import services.synth.objects.compilation.{CompiledDspGraph, SynthDiagnostic}
import services.synth.objects.patch.RevisionId

enum MutationResult:
  case Applied(revisionId: RevisionId, graph: CompiledDspGraph)
  case Rejected(diagnostics: List[SynthDiagnostic])

object MutationResult:
  given Encoder[MutationResult] = Encoder.instance {
    case Applied(id, graph) =>
      Json.obj("status" -> "applied".asJson, "revisionId" -> id.asJson, "graph" -> graph.asJson)
    case Rejected(diagnostics) =>
      Json.obj("status" -> "rejected".asJson, "diagnostics" -> diagnostics.asJson)
  }

  given Decoder[MutationResult] = Decoder.instance { cursor =>
    cursor.get[String]("status").flatMap {
      case "applied" =>
        for
          id <- cursor.get[RevisionId]("revisionId")
          graph <- cursor.get[CompiledDspGraph]("graph")
        yield Applied(id, graph)
      case "rejected" => cursor.get[List[SynthDiagnostic]]("diagnostics").map(Rejected.apply)
      case _ => Left(DecodingFailure("Unknown mutation status", cursor.downField("status").history))
    }
  }
