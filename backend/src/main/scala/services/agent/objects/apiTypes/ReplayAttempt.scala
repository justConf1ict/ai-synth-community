package services.agent.objects.apiTypes

import io.circe.{Decoder, Encoder, Json}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.synth.objects.compilation.{CompiledDspGraph, SynthDiagnostic}
import services.agent.objects.AttemptSource

final case class ReplayAttempt(
  source: AttemptSource,
  operations: Json,
  diagnostics: List[SynthDiagnostic],
  recordedDiagnostics: List[SynthDiagnostic],
  graph: Option[CompiledDspGraph]
)

object ReplayAttempt:
  given Encoder[ReplayAttempt] = deriveEncoder
  given Decoder[ReplayAttempt] = deriveDecoder
