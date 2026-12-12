package services.auth.api

import cats.effect.IO
import java.sql.Connection
import services.auth.objects.UserId
import services.auth.tables.UserSessionsTable.UserSessionsTable
import services.auth.utils.Credentials
import services.system.HttpError
import services.system.api.APIMessage

final case class ResolveTokenMessage(userToken: String) extends APIMessage[UserId]:
  override def plan(connection: Connection): IO[UserId] =
    UserSessionsTable.resolve(connection, Credentials.tokenHash(userToken))
      .flatMap(id => IO.fromOption(id)(HttpError.Unauthorized("登录已失效。")))
