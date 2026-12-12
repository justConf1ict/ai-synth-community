package services.synth.tables.SynthPatchesTable

import cats.effect.IO
import java.sql.Connection
import scala.util.Using

object SynthPatchesTableInitializer:
  private val initializeSql =
    """CREATE TABLE IF NOT EXISTS synth_patches (
      |  id UUID PRIMARY KEY,
      |  user_id UUID NOT NULL REFERENCES synth_users(id),
      |  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100)
      |)""".stripMargin
  def initialize(connection: Connection): IO[Unit] = IO.blocking {
    Using.resource(connection.createStatement())(_.executeUpdate(initializeSql))
    ()
  }
