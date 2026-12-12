package services.auth.tables.UserSessionsTable

import cats.effect.IO
import java.sql.Connection
import java.util.UUID
import scala.util.Using
import services.auth.objects.UserId

object UserSessionsTable:
  private val insertSql = """
    INSERT INTO synth_user_sessions(token_hash, user_id, expires_at)
    VALUES (?, ?, CURRENT_TIMESTAMP + INTERVAL '8 hours')
  """
  def insert(connection: Connection, tokenHash: String, userId: UserId): IO[Unit] = IO.blocking {
    Using.resource(connection.prepareStatement(insertSql)) { statement =>
      statement.setString(1, tokenHash)
      statement.setObject(2, userId.value)
      statement.executeUpdate()
      ()
    }
  }

  private val resolveSql = """
    SELECT user_id FROM synth_user_sessions WHERE token_hash = ? AND expires_at > CURRENT_TIMESTAMP
  """
  def resolve(connection: Connection, tokenHash: String): IO[Option[UserId]] = IO.blocking {
    Using.resource(connection.prepareStatement(resolveSql)) { statement =>
      statement.setString(1, tokenHash)
      Using.resource(statement.executeQuery()) { rows =>
        Option.when(rows.next())(UserId(rows.getObject("user_id", classOf[UUID])))
      }
    }
  }
