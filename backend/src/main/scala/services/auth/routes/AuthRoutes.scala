package services.auth.routes

import cats.effect.IO
import io.circe.Json
import io.circe.generic.auto.*
import io.circe.syntax.*
import java.sql.Connection
import services.auth.api.{LoginMessage, RegisterUserMessage, ResolveTokenMessage}
import services.auth.objects.apiTypes.AuthResponse
import services.system.api.RegisteredAPIMessage
import services.system.api.RegisteredAPIMessage.api

object AuthRoutes:
  val apiMessages: List[RegisteredAPIMessage] = List(
    api[RegisterUserMessage, AuthResponse],
    api[LoginMessage, AuthResponse]
  )

  def resolveUserToken(token: String, connection: Connection): IO[Json] =
    ResolveTokenMessage(token).plan(connection).map(_.asJson)
