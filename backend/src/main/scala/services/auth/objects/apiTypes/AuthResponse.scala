package services.auth.objects.apiTypes

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.auth.objects.UserId

final case class AuthResponse(userId: UserId, username: String, userToken: String)

object AuthResponse:
  given Encoder[AuthResponse] = deriveEncoder
  given Decoder[AuthResponse] = deriveDecoder
