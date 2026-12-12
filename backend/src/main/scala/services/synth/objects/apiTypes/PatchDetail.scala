package services.synth.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.synth.objects.compilation.CompiledDspGraph
import services.synth.objects.patch.{PatchId, RevisionId, SynthPatch}
import services.synth.utils.SynthCompiler

final case class PatchDetail(
  patchId: PatchId,
  name: String,
  revisionId: RevisionId,
  patch: SynthPatch,
  graph: CompiledDspGraph
)

object PatchDetail:
  given Encoder[PatchDetail] = deriveEncoder
  given Decoder[PatchDetail] = deriveDecoder[PatchDetail].emap { response =>
    Either.cond(SynthCompiler.validateAndCompile(response.patch).contains(response.graph), response,
      "The supplied patch and compiled graph disagree")
  }
