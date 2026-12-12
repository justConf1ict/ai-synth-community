package services.agent.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.synth.objects.patch.RevisionId
import services.agent.objects.{AgentSessionId, AgentStatus}

final case class AgentSessionSummary(
  sessionId: AgentSessionId,
  baseRevisionId: RevisionId,
  goal: Option[String],
  status: AgentStatus
)

object AgentSessionSummary:
  given Encoder[AgentSessionSummary] = deriveEncoder
  given Decoder[AgentSessionSummary] = deriveDecoder
