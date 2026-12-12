package services.synth.objects.apiTypes

import io.circe.Encoder
import io.circe.generic.semiauto.deriveEncoder
import services.synth.objects.patch.{PatchId, RevisionId}

final case class PatchSummary(
  patchId: PatchId,
  name: String,
  revisionId: RevisionId
)

object PatchSummary:
  given Encoder[PatchSummary] = deriveEncoder
