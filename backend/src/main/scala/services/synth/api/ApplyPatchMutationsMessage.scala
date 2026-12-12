package services.synth.api

import cats.effect.IO
import java.sql.Connection
import java.util.UUID
import services.synth.objects.patch.{PatchId, PatchOp, RevisionId}
import services.auth.objects.UserId
import services.synth.objects.apiTypes.MutationResult
import services.synth.tables.PatchRevisionsTable.PatchRevisionsTable
import services.synth.tables.SynthPatchesTable.SynthPatchesTable
import services.synth.utils.SynthCompiler
import services.system.HttpError
import services.system.api.APIMessage

/** Internal commit boundary. External JSON cannot construct this message. */
final case class ApplyPatchMutationsMessage(userId: UserId, patchId: PatchId, baseRevisionId: RevisionId, ops: List[PatchOp])
    extends APIMessage[MutationResult]:
  def plan(connection: Connection): IO[MutationResult] =
    for
      owned <- SynthPatchesTable.lockOwned(connection, patchId, userId)
      _ <- IO.raiseUnless(owned)(HttpError.NotFound("音色不存在。"))
      // Read the head after the lock has been acquired, including after waiting on another writer.
      current <- SynthPatchesTable.findOwned(connection, patchId, userId)
        .flatMap(IO.fromOption(_)(HttpError.NotFound("音色不存在。")))
      _ <- IO.raiseUnless(current.revisionId == baseRevisionId)(HttpError.Conflict("音色已更新，请重新打开后再提交。"))
      patch <- PatchRevisionsTable.read(connection, patchId, baseRevisionId)
      result <- SynthCompiler.applyOps(patch, ops) match
        case Left(errors) => IO.pure(MutationResult.Rejected(errors))
        case Right((candidate, graph)) =>
          for
            revisionId <- IO(RevisionId(UUID.randomUUID()))
            _ <- PatchRevisionsTable.append(connection, revisionId, patchId, Some(baseRevisionId), candidate)
          yield MutationResult.Applied(revisionId, graph)
    yield result
