package services.auth.tables.UserSessionsTable

import cats.effect.IO
import java.sql.Connection
import scala.util.Using

object UserSessionsTableInitializer:
  private val initializeSql = """
    CREATE TABLE IF NOT EXISTS synth_user_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id UUID NOT NULL REFERENCES synth_users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL
    )
  """
  def initialize(connection: Connection): IO[Unit] = IO.blocking {
    Using.resource(connection.createStatement())(_.executeUpdate(initializeSql))
    ()
  }
