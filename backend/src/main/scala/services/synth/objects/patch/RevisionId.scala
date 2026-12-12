package services.synth.objects.patch

import io.circe.{Decoder, Encoder}
import java.util.UUID

opaque type RevisionId = UUID

object RevisionId:
  def apply(value: UUID): RevisionId = value
  extension (id: RevisionId) def value: UUID = id

  given Encoder[RevisionId] = Encoder.encodeUUID
  given Decoder[RevisionId] = Decoder.decodeUUID
