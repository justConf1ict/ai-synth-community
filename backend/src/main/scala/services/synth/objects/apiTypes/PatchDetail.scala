package services.synth.objects.apiTypes

import io.circe.Encoder
import io.circe.generic.semiauto.deriveEncoder
import services.synth.objects.compilation.CompiledDspGraph
import services.synth.objects.patch.{PatchId, RevisionId, SynthPatch}

final case class PatchDetail(
  patchId: PatchId,
  name: String,
  revisionId: RevisionId,
  patch: SynthPatch,
  graph: CompiledDspGraph
)

object PatchDetail:
  given Encoder[PatchDetail] = deriveEncoder
