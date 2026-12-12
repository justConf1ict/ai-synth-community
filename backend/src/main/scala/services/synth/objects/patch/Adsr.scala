package services.synth.objects.patch

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import io.circe.syntax.*
import services.synth.objects.parameters.{Normalized, Seconds}

final case class Adsr(
  attackSeconds: Seconds,
  decaySeconds: Seconds,
  sustain: Normalized,
  releaseSeconds: Seconds,
  holdSeconds: Seconds = Seconds.zero
)

object Adsr:
  given Encoder.AsObject[Adsr] = deriveEncoder
  given Decoder[Adsr] = deriveDecoder[Adsr].prepare { cursor =>
    // Earlier presets entered decay immediately after attack.
    if cursor.downField("holdSeconds").succeeded then cursor
    else cursor.withFocus(_.mapObject(_.add("holdSeconds", Seconds.zero.asJson)))
  }

  val default = Adsr(
    Seconds.defaultAttack,
    Seconds.defaultDecay,
    Normalized.half,
    Seconds.defaultRelease
  )
