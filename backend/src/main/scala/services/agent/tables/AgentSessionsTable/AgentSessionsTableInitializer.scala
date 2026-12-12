package services.agent.tables.AgentSessionsTable

import cats.effect.IO
import java.sql.Connection
import scala.util.Using

object AgentSessionsTableInitializer:
  private val initializeSql = """
    CREATE TABLE IF NOT EXISTS agent_sessions (
      id uuid PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES synth_users(id),
      patch_id uuid NOT NULL REFERENCES synth_patches(id) DEFERRABLE INITIALLY DEFERRED,
      base_revision_id uuid NOT NULL REFERENCES patch_revisions(id) DEFERRABLE INITIALLY DEFERRED,
      base_patch jsonb NOT NULL,
      goal text,
      attempts json[] NOT NULL DEFAULT ARRAY[]::json[],
      status text CHECK (status IN ('applied','rejected','providerUnavailable','revisionConflict')),
      result_revision_id uuid REFERENCES patch_revisions(id) DEFERRABLE INITIALLY DEFERRED,
      result_message text,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  """
  def initialize(connection: Connection): IO[Unit] = IO.blocking {
    Using.resource(connection.createStatement())(_.execute(initializeSql))
    ()
  }
