package services.agent.api

import cats.effect.IO
import cats.syntax.all.*
import io.circe.Decoder
import io.circe.generic.semiauto.deriveDecoder
import java.sql.Connection
import services.synth.objects.patch.PatchOp
import services.agent.objects.AgentSessionId
import services.agent.objects.apiTypes.{AgentReplayResponse, ReplayAttempt}
import services.agent.tables.AgentSessionsTable.AgentSessionsTable
import services.auth.objects.UserId
import services.synth.api.PreviewPatchMutationsMessage
import services.system.HttpError
import services.system.api.APIWithTokenMessage

final case class ReplayAgentSessionMessage(userId: UserId, sessionId: AgentSessionId)
    extends APIWithTokenMessage[AgentReplayResponse]:
  def plan(connection: Connection): IO[AgentReplayResponse] =
    for
      session <- AgentSessionsTable.findOwned(connection, userId, sessionId).flatMap(found =>
        IO.fromOption(found)(HttpError.NotFound("Unknown agent session.")))
      attempts <- session.attempts.traverse { attempt =>
        val checked = PatchOp.decodeBatch(attempt.operations) match
          case Left(errors) => IO.pure(Left(errors))
          case Right(ops) => PreviewPatchMutationsMessage(session.basePatch, ops).plan(connection)
        checked.map {
          case Left(errors) => ReplayAttempt(attempt.source, attempt.operations, errors, attempt.diagnostics, None)
          case Right(graph) => ReplayAttempt(attempt.source, attempt.operations, Nil, attempt.diagnostics, Some(graph))
        }
      }
    yield AgentReplayResponse(session.id, session.baseRevisionId, session.status,
      session.resultRevisionId, session.resultMessage, attempts, historical = true)

object ReplayAgentSessionMessage:
  given Decoder[ReplayAgentSessionMessage] = deriveDecoder
