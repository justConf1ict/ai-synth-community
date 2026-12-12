package services.agent.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.synth.objects.patch.RevisionId
import services.agent.objects.{AgentSessionId, AgentStatus}

final case class AgentReplayResponse(
  sessionId: AgentSessionId,
  baseRevisionId: RevisionId,
  recordedStatus: AgentStatus,
  recordedRevisionId: Option[RevisionId],
  recordedMessage: Option[String],
  attempts: List[ReplayAttempt],
  historical: Boolean
)

object AgentReplayResponse:
  given Encoder[AgentReplayResponse] = deriveEncoder
  given Decoder[AgentReplayResponse] = deriveDecoder
