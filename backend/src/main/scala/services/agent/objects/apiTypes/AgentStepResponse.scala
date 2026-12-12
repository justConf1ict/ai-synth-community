package services.agent.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.synth.objects.patch.RevisionId
import services.agent.objects.{AgentAttempt, AgentSessionId}

final case class AgentStepResponse(
  sessionId: AgentSessionId,
  baseRevisionId: RevisionId,
  attempts: List[AgentAttempt],
  result: AgentOutcome
)

object AgentStepResponse:
  given Encoder[AgentStepResponse] = deriveEncoder
  given Decoder[AgentStepResponse] = deriveDecoder
