package services.synth.api

import cats.effect.IO
import java.sql.Connection
import java.util.UUID
import services.synth.objects.patch.{PatchId, RevisionId, SynthPatch}
import services.auth.objects.UserId
import services.synth.objects.apiTypes.PatchDetail
import services.synth.tables.PatchRevisionsTable.PatchRevisionsTable
import services.synth.tables.SynthPatchesTable.SynthPatchesTable
import services.synth.utils.CompileStoredPatch
import services.system.HttpError
import services.system.api.APIWithTokenMessage

final case class CreatePatchMessage(userId: UserId, name: String) extends APIWithTokenMessage[PatchDetail]:
  def plan(connection: Connection): IO[PatchDetail] =
    val title = name.trim
    if title.isEmpty || title.length > 100 then IO.raiseError(HttpError.BadRequest("音色名称须为 1 至 100 个字符。"))
    else
      val patch = SynthPatch.default
      for
        graph <- CompileStoredPatch(patch)
        patchId <- IO(PatchId(UUID.randomUUID()))
        revisionId <- IO(RevisionId(UUID.randomUUID()))
        _ <- SynthPatchesTable.insert(connection, patchId, userId, title)
        _ <- PatchRevisionsTable.append(connection, revisionId, patchId, None, patch)
      yield PatchDetail(patchId, title, revisionId, patch, graph)
