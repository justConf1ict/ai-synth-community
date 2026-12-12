package services.auth.tables.UsersTable

import cats.effect.IO
import java.sql.Connection
import scala.util.Using

object UsersTableInitializer:
  private val initializeSql = """
    CREATE TABLE IF NOT EXISTS synth_users (
      id UUID PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL
    )
  """
  def initialize(connection: Connection): IO[Unit] = IO.blocking {
    Using.resource(connection.createStatement())(_.executeUpdate(initializeSql))
    ()
  }
