package services.synth.tables.PatchRevisionsTable

import cats.effect.IO
import io.circe.parser.decode
import io.circe.syntax.*
import java.sql.{Connection, Types}
import scala.util.Using
import services.synth.objects.patch.{PatchId, RevisionId, SynthPatch}

object PatchRevisionsTable:
  private val appendSql = "INSERT INTO patch_revisions (id,patch_id,parent_id,snapshot) VALUES (?,?,?,?::jsonb)"
  def append(connection: Connection, id: RevisionId, patchId: PatchId, parent: Option[RevisionId], patch: SynthPatch): IO[Unit] = IO.blocking {
    Using.resource(connection.prepareStatement(appendSql)) { st =>
      st.setObject(1, id.value)
      st.setObject(2, patchId.value)
      parent match
        case Some(revisionId) => st.setObject(3, revisionId.value)
        case None => st.setNull(3, Types.OTHER)
      st.setString(4, patch.asJson.noSpaces)
      st.executeUpdate()
    }
    ()
  }

  private val readSql = "SELECT snapshot::text FROM patch_revisions WHERE patch_id=? AND id=?"
  def read(connection: Connection, patchId: PatchId, id: RevisionId): IO[SynthPatch] = IO.blocking {
    Using.resource(connection.prepareStatement(readSql)) { st =>
      st.setObject(1, patchId.value)
      st.setObject(2, id.value)
      Using.resource(st.executeQuery()) { rs =>
        if !rs.next() then throw new IllegalStateException("Missing referenced patch revision")
        decode[SynthPatch](rs.getString(1)).fold(throw _, identity)
      }
    }
  }
