package services.synth.api

import cats.effect.IO
import java.sql.Connection
import services.synth.objects.compilation.{CompiledDspGraph, SynthDiagnostic}
import services.synth.objects.patch.{PatchOp, SynthPatch}
import services.synth.utils.SynthCompiler
import services.system.api.APIMessage

/** Replay evaluates an immutable historical base without advancing a user's patch. */
final case class PreviewPatchMutationsMessage(patch: SynthPatch, ops: List[PatchOp])
    extends APIMessage[Either[List[SynthDiagnostic], CompiledDspGraph]]:
  def plan(connection: Connection): IO[Either[List[SynthDiagnostic], CompiledDspGraph]] =
    IO.pure(SynthCompiler.applyOps(patch, ops).map(_._2))
