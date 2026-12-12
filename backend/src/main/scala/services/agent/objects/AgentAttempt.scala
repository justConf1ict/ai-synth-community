package services.agent.objects

import io.circe.{Decoder, Encoder, Json}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.synth.objects.compilation.SynthDiagnostic

final case class AgentAttempt(source: AttemptSource, operations: Json, diagnostics: List[SynthDiagnostic])

object AgentAttempt:
  given Encoder[AgentAttempt] = deriveEncoder
  given Decoder[AgentAttempt] = deriveDecoder
