package services.auth.api

import cats.effect.IO
import java.sql.Connection
import java.util.UUID
import services.auth.objects.{StoredUser, UserId}
import services.auth.objects.apiTypes.AuthResponse
import services.auth.tables.UsersTable.UsersTable
import services.auth.utils.{Credentials, IssueSession}
import services.system.HttpError
import services.system.api.APIMessage

final case class RegisterUserMessage(username: String, password: String) extends APIMessage[AuthResponse]:
  override def plan(connection: Connection): IO[AuthResponse] =
    val name = Credentials.normalizedUsername(username)
    if name.length < 3 || name.length > 80 then
      IO.raiseError(HttpError.BadRequest("用户名长度须为 3 至 80 个字符。"))
    else if password.length < 6 || password.length > 1024 then
      IO.raiseError(HttpError.BadRequest("密码长度须为 6 至 1024 个字符。"))
    else
      for
        user <- IO.blocking {
          val salt = Credentials.randomSecret(16)
          StoredUser(UserId(UUID.randomUUID()), name, salt, Credentials.passwordHash(password, salt))
        }
        inserted <- UsersTable.insert(connection, user)
        _ <- IO.raiseUnless(inserted)(HttpError.Conflict("用户名已存在。"))
        session <- IssueSession(connection, user)
      yield session
