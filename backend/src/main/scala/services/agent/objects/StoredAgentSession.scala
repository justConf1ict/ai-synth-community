package services.agent.objects

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.synth.objects.patch.{RevisionId, SynthPatch}

final case class StoredAgentSession(
  id: AgentSessionId,
  baseRevisionId: RevisionId,
  basePatch: SynthPatch,
  attempts: List[AgentAttempt],
  status: AgentStatus,
  resultRevisionId: Option[RevisionId],
  resultMessage: Option[String]
)

object StoredAgentSession:
  given Encoder[StoredAgentSession] = deriveEncoder
  given Decoder[StoredAgentSession] = deriveDecoder
