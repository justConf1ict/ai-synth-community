package services.auth.tables.UsersTable

import cats.effect.IO
import java.sql.Connection
import java.util.UUID
import scala.util.Using
import services.auth.objects.{StoredUser, UserId}

object UsersTable:
  private val insertSql = """
    INSERT INTO synth_users(id, username, password_salt, password_hash)
    VALUES (?, ?, ?, ?) ON CONFLICT (username) DO NOTHING
  """
  def insert(connection: Connection, user: StoredUser): IO[Boolean] = IO.blocking {
    Using.resource(connection.prepareStatement(insertSql)) { statement =>
      statement.setObject(1, user.id.value)
      statement.setString(2, user.username)
      statement.setString(3, user.passwordSalt)
      statement.setString(4, user.passwordHash)
      statement.executeUpdate() == 1
    }
  }

  private val findByUsernameSql = """
    SELECT id, username, password_salt, password_hash FROM synth_users WHERE username = ?
  """
  def findByUsername(connection: Connection, username: String): IO[Option[StoredUser]] = IO.blocking {
    Using.resource(connection.prepareStatement(findByUsernameSql)) { statement =>
      statement.setString(1, username)
      Using.resource(statement.executeQuery()) { rows =>
        Option.when(rows.next())(StoredUser(
          UserId(rows.getObject("id", classOf[UUID])), rows.getString("username"),
          rows.getString("password_salt"), rows.getString("password_hash")
        ))
      }
    }
  }
