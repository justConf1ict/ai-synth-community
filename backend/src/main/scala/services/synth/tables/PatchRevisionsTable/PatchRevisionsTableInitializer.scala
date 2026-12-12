package services.synth.tables.PatchRevisionsTable

import cats.effect.IO
import java.sql.Connection
import scala.util.Using

object PatchRevisionsTableInitializer:
  private val initializeSql =
    """CREATE TABLE IF NOT EXISTS patch_revisions (
      |  id UUID PRIMARY KEY,
      |  patch_id UUID NOT NULL REFERENCES synth_patches(id),
      |  sequence_number BIGINT GENERATED ALWAYS AS IDENTITY,
      |  parent_id UUID REFERENCES patch_revisions(id),
      |  snapshot JSONB NOT NULL,
      |  UNIQUE (patch_id, sequence_number)
      |)""".stripMargin
  def initialize(connection: Connection): IO[Unit] = IO.blocking {
    Using.resource(connection.createStatement())(_.executeUpdate(initializeSql))
    ()
  }
