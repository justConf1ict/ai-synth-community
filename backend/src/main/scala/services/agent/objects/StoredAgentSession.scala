package services.agent.objects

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
