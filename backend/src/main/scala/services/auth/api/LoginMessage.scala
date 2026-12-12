package services.auth.api

import cats.effect.IO
import java.sql.Connection
import services.auth.objects.apiTypes.AuthResponse
import services.auth.tables.UsersTable.UsersTable
import services.auth.utils.{Credentials, IssueSession}
import services.system.HttpError
import services.system.api.APIMessage

final case class LoginMessage(username: String, password: String) extends APIMessage[AuthResponse]:
  override def plan(connection: Connection): IO[AuthResponse] =
    val invalid = HttpError.Unauthorized("用户名或密码错误。")
    for
      row <- UsersTable.findByUsername(connection, Credentials.normalizedUsername(username))
      user <- IO.fromOption(row)(invalid)
      matches <- IO.blocking(password.length <= 1024 && Credentials.passwordMatches(password, user.passwordSalt, user.passwordHash))
      _ <- IO.raiseUnless(matches)(invalid)
      session <- IssueSession(connection, user)
    yield session
