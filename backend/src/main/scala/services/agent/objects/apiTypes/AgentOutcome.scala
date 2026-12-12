package services.agent.objects.apiTypes

import io.circe.{Decoder, Encoder, Json}
import io.circe.syntax.*
import services.synth.objects.compilation.{CompiledDspGraph, SynthDiagnostic}
import services.synth.objects.patch.RevisionId
import services.agent.objects.AgentStatus

enum AgentOutcome(val status: AgentStatus):
  case Applied(revisionId: RevisionId, graph: CompiledDspGraph) extends AgentOutcome(AgentStatus.Applied)
  case Rejected(diagnostics: List[SynthDiagnostic]) extends AgentOutcome(AgentStatus.Rejected)
  case ProviderUnavailable(message: String) extends AgentOutcome(AgentStatus.ProviderUnavailable)
  case RevisionConflict extends AgentOutcome(AgentStatus.RevisionConflict)

object AgentOutcome:
  given Encoder[AgentOutcome] = Encoder.instance { outcome =>
    val content = outcome match
      case AgentOutcome.Applied(id, graph) => Json.obj("revisionId" -> id.asJson, "graph" -> graph.asJson)
      case AgentOutcome.Rejected(errors) => Json.obj("diagnostics" -> errors.asJson)
      case AgentOutcome.ProviderUnavailable(message) => Json.obj("message" -> message.asJson)
      case AgentOutcome.RevisionConflict => Json.obj()
    content.deepMerge(Json.obj("status" -> outcome.status.asJson))
  }

  given Decoder[AgentOutcome] = Decoder.instance { cursor =>
    cursor.get[AgentStatus]("status").flatMap {
      case AgentStatus.Applied =>
        for
          id <- cursor.get[RevisionId]("revisionId")
          graph <- cursor.get[CompiledDspGraph]("graph")
        yield Applied(id, graph)
      case AgentStatus.Rejected => cursor.get[List[SynthDiagnostic]]("diagnostics").map(Rejected.apply)
      case AgentStatus.ProviderUnavailable => cursor.get[String]("message").map(ProviderUnavailable.apply)
      case AgentStatus.RevisionConflict => Right(RevisionConflict)
    }
  }
