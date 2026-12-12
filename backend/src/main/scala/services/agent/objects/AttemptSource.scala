package services.agent.objects

import io.circe.{Decoder, Encoder}

enum AttemptSource(val wire: String):
  case Submitted extends AttemptSource("submitted")
  case Model extends AttemptSource("model")

object AttemptSource:
  given Encoder[AttemptSource] = Encoder.encodeString.contramap(_.wire)
  given Decoder[AttemptSource] = Decoder.decodeString.emap(value =>
    values.find(_.wire == value).toRight(s"Unknown attempt source: $value")
  )
