package services.synth.api

import cats.effect.IO
import java.sql.Connection
import services.auth.objects.UserId
import services.synth.objects.apiTypes.PatchSummary
import services.synth.tables.SynthPatchesTable.SynthPatchesTable
import services.system.api.APIWithTokenMessage

final case class ListUserPatchesMessage(userId: UserId) extends APIWithTokenMessage[List[PatchSummary]]:
  def plan(connection: Connection): IO[List[PatchSummary]] =
    SynthPatchesTable.listOwned(connection, userId)
