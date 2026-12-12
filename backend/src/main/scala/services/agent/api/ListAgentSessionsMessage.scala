package services.agent.api

import cats.effect.IO
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.synth.objects.patch.PatchId
import services.agent.objects.apiTypes.AgentSessionSummary
import services.agent.tables.AgentSessionsTable.AgentSessionsTable
import services.auth.objects.UserId
import services.system.api.APIWithTokenMessage

final case class ListAgentSessionsMessage(userId: UserId, patchId: PatchId)
    extends APIWithTokenMessage[List[AgentSessionSummary]]:
  def plan(connection: Connection): IO[List[AgentSessionSummary]] =
    AgentSessionsTable.listOwned(connection, userId, patchId)

object ListAgentSessionsMessage:
  given Decoder[ListAgentSessionsMessage] = deriveDecoder
