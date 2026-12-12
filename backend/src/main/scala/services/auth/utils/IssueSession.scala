package services.auth.utils

import cats.effect.IO
import java.sql.Connection
import services.auth.objects.StoredUser
import services.auth.objects.apiTypes.AuthResponse
import services.auth.tables.UserSessionsTable.UserSessionsTable

object IssueSession:
  private[auth] def apply(connection: Connection, user: StoredUser): IO[AuthResponse] =
    for
      token <- IO.blocking(Credentials.randomSecret(32))
      _ <- UserSessionsTable.insert(connection, Credentials.tokenHash(token), user.id)
    yield AuthResponse(user.id, user.username, token)
