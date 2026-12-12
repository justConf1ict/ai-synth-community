package services.agent.objects.apiTypes

import io.circe.{Encoder, Json}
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
