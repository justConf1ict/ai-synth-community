package services.synth.objects.patch

import io.circe.{Decoder, Encoder}
import java.util.UUID

opaque type PatchId = UUID

object PatchId:
  def apply(value: UUID): PatchId = value
  extension (id: PatchId) def value: UUID = id

  given Encoder[PatchId] = Encoder.encodeUUID
  given Decoder[PatchId] = Decoder.decodeUUID
