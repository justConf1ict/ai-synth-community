package services.synth.tables.SynthPatchesTable

import cats.effect.IO
import java.sql.{Connection, ResultSet}
import java.util.UUID
import scala.util.Using
import services.synth.objects.patch.{PatchId, RevisionId}
import services.auth.objects.UserId
import services.synth.objects.apiTypes.PatchSummary

object SynthPatchesTable:
  private val insertSql = "INSERT INTO synth_patches (id,user_id,name) VALUES (?,?,?)"
  def insert(connection: Connection, id: PatchId, owner: UserId, name: String): IO[Unit] = IO.blocking {
    Using.resource(connection.prepareStatement(insertSql)) { st =>
      st.setObject(1, id.value)
      st.setObject(2, owner.value)
      st.setString(3, name)
      st.executeUpdate()
    }
    ()
  }

  private val lockOwnedSql = "SELECT id FROM synth_patches WHERE id=? AND user_id=? FOR UPDATE"
  def lockOwned(connection: Connection, id: PatchId, owner: UserId): IO[Boolean] = IO.blocking {
    Using.resource(connection.prepareStatement(lockOwnedSql)) { st =>
      st.setObject(1, id.value)
      st.setObject(2, owner.value)
      Using.resource(st.executeQuery())(_.next())
    }
  }

  private val withLatestRevision =
    """SELECT p.id, p.name, r.id AS revision_id FROM synth_patches p
      |JOIN LATERAL (
      |  SELECT id FROM patch_revisions WHERE patch_id = p.id ORDER BY sequence_number DESC LIMIT 1
      |) r ON true""".stripMargin

  private val listOwnedSql = withLatestRevision + " WHERE p.user_id=? ORDER BY p.name, p.id"
  def listOwned(connection: Connection, owner: UserId): IO[List[PatchSummary]] = IO.blocking {
    Using.resource(connection.prepareStatement(listOwnedSql)) { st =>
      st.setObject(1, owner.value)
      Using.resource(st.executeQuery()) { rs =>
        Iterator.continually(rs.next()).takeWhile(identity).map(_ => readSummary(rs)).toList
      }
    }
  }

  private val findOwnedSql = withLatestRevision + " WHERE p.id=? AND p.user_id=?"
  def findOwned(connection: Connection, id: PatchId, owner: UserId): IO[Option[PatchSummary]] = IO.blocking {
    Using.resource(connection.prepareStatement(findOwnedSql)) { st =>
      st.setObject(1, id.value)
      st.setObject(2, owner.value)
      Using.resource(st.executeQuery())(rs => Option.when(rs.next())(readSummary(rs)))
    }
  }

  private def readSummary(rs: ResultSet): PatchSummary =
    PatchSummary(PatchId(rs.getObject("id", classOf[UUID])), rs.getString("name"),
      RevisionId(rs.getObject("revision_id", classOf[UUID])))
