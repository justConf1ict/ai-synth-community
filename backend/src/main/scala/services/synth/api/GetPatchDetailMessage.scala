package services.synth.api

import cats.effect.IO
import java.sql.Connection
import services.synth.objects.patch.PatchId
import services.auth.objects.UserId
import services.synth.objects.apiTypes.PatchDetail
import services.synth.tables.PatchRevisionsTable.PatchRevisionsTable
import services.synth.tables.SynthPatchesTable.SynthPatchesTable
import services.synth.utils.CompileStoredPatch
import services.system.HttpError
import services.system.api.APIWithTokenMessage

final case class GetPatchDetailMessage(userId: UserId, patchId: PatchId) extends APIWithTokenMessage[PatchDetail]:
  def plan(connection: Connection): IO[PatchDetail] =
    for
      summary <- SynthPatchesTable.findOwned(connection, patchId, userId)
        .flatMap(IO.fromOption(_)(HttpError.NotFound("音色不存在。")))
      patch <- PatchRevisionsTable.read(connection, patchId, summary.revisionId)
      graph <- CompileStoredPatch(patch)
    yield PatchDetail(patchId, summary.name, summary.revisionId, patch, graph)
