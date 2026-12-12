package services.synth.utils

import cats.effect.IO
import services.synth.objects.compilation.CompiledDspGraph
import services.synth.objects.patch.SynthPatch

private[synth] object CompileStoredPatch:
  private[synth] def apply(patch: SynthPatch): IO[CompiledDspGraph] =
    IO.fromEither(SynthCompiler.validateAndCompile(patch).left.map { diagnostics =>
      new IllegalStateException(s"Invalid stored patch: $diagnostics")
    })
