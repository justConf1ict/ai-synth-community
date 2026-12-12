package services.auth.objects

import io.circe.{Decoder, Encoder}
import java.util.UUID

opaque type UserId = UUID

object UserId:
  def apply(id: UUID): UserId = id
  extension (id: UserId) def value: UUID = id
  given Encoder[UserId] = Encoder.encodeUUID.contramap(_.value)
  given Decoder[UserId] = Decoder.decodeUUID.map(UserId.apply)
