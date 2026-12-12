package services.agent.api

import cats.effect.IO
import io.circe.{Decoder, Json}
import java.sql.Connection
import services.synth.objects.patch.{PatchId, PatchOp}
import services.agent.objects.apiTypes.{AgentOutcome, AgentStepResponse}
import services.agent.tables.AgentSessionsTable.AgentSessionsTable
import services.agent.utils.{AgentDesign, ModelClient}
import services.auth.objects.UserId
import services.synth.api.{ApplyPatchMutationsMessage, GetPatchDetailMessage, PreviewPatchMutationsMessage}
import services.synth.objects.apiTypes.MutationResult
import services.system.HttpError
import services.system.api.APIWithTokenMessage

final case class ExecuteAgentDesignStepMessage(userId: UserId, patchId: PatchId,
                                              goal: Option[String], operations: Option[Json])
    extends APIWithTokenMessage[AgentStepResponse]:
  def plan(connection: Connection): IO[AgentStepResponse] =
    val prompt = goal.map(_.trim).filter(_.nonEmpty)
    if operations.isEmpty && prompt.isEmpty then
      IO.raiseError(HttpError.BadRequest("A goal or operations field is required."))
    else for
      base <- GetPatchDetailMessage(userId, patchId).plan(connection)
      session <- AgentSessionsTable.start(connection, userId, patchId, base.revisionId, base.patch, prompt)
      execution <- AgentDesign.run(
        operations, prompt.isDefined,
        previous => ModelClient.generate(prompt.getOrElse(""), base.patch, previous),
        raw => {
          PatchOp.decodeBatch(raw) match
            case Left(errors) => IO.pure(MutationResult.Rejected(errors))
            case Right(ops) =>
              PreviewPatchMutationsMessage(base.patch, ops).plan(connection).flatMap {
                case Left(errors) => IO.pure(MutationResult.Rejected(errors))
                case Right(_) => ApplyPatchMutationsMessage(userId, patchId, base.revisionId, ops).plan(connection)
              }
        },
        attempt => AgentSessionsTable.appendAttempt(connection, session, attempt)
      )
      (attempts, result) = execution
      revision = result match
        case AgentOutcome.Applied(id, _) => Some(id)
        case _ => None
      message = result match
        case AgentOutcome.ProviderUnavailable(detail) => Some(detail)
        case _ => None
      _ <- AgentSessionsTable.finish(connection, session, result.status, revision, message)
    yield AgentStepResponse(session, base.revisionId, attempts, result)

object ExecuteAgentDesignStepMessage:
  given Decoder[ExecuteAgentDesignStepMessage] = Decoder.instance { cursor =>
    for
      owner <- cursor.get[UserId]("userId")
      patch <- cursor.get[PatchId]("patchId")
      goal <- cursor.get[Option[String]]("goal")
    yield ExecuteAgentDesignStepMessage(owner, patch, goal, cursor.downField("operations").focus)
  }
