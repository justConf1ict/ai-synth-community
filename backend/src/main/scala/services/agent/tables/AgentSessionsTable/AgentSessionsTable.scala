package services.agent.tables.AgentSessionsTable

import cats.effect.IO
import io.circe.Decoder
import io.circe.parser.decode
import io.circe.syntax.*
import java.sql.{Connection, ResultSet, Types}
import java.util.UUID
import scala.util.Using
import services.synth.objects.patch.{PatchId, RevisionId, SynthPatch}
import services.agent.objects.*
import services.agent.objects.apiTypes.AgentSessionSummary
import services.auth.objects.UserId

object AgentSessionsTable:
  private val startSql = """
    INSERT INTO agent_sessions (id, user_id, patch_id, base_revision_id, base_patch, goal)
    VALUES (?, ?, ?, ?, CAST(? AS jsonb), ?)
  """
  def start(connection: Connection, owner: UserId, patchId: PatchId, revision: RevisionId,
            base: SynthPatch, goal: Option[String]): IO[AgentSessionId] = IO.blocking {
    val id = UUID.randomUUID()
    Using.resource(connection.prepareStatement(startSql)) { statement =>
      statement.setObject(1, id)
      statement.setObject(2, owner.value)
      statement.setObject(3, patchId.value)
      statement.setObject(4, revision.value)
      statement.setString(5, base.asJson.noSpaces)
      goal match
        case Some(text) => statement.setString(6, text)
        case None => statement.setNull(6, Types.VARCHAR)
      statement.executeUpdate()
    }
    AgentSessionId(id)
  }

  private val appendSql = """
    UPDATE agent_sessions SET attempts = array_append(attempts, CAST(? AS json))
    WHERE id = ? AND status IS NULL
  """
  def appendAttempt(connection: Connection, id: AgentSessionId, attempt: AgentAttempt): IO[Unit] = IO.blocking {
    Using.resource(connection.prepareStatement(appendSql)) { statement =>
      statement.setString(1, attempt.asJson.noSpaces)
      statement.setObject(2, id.value)
      require(statement.executeUpdate() == 1, "Agent session is not active")
    }
  }

  private val finishSql = """
    UPDATE agent_sessions SET status = ?, result_revision_id = ?, result_message = ?
    WHERE id = ? AND status IS NULL
  """
  def finish(connection: Connection, id: AgentSessionId, status: AgentStatus,
             revision: Option[RevisionId], message: Option[String]): IO[Unit] = IO.blocking {
    Using.resource(connection.prepareStatement(finishSql)) { statement =>
      statement.setString(1, status.wire)
      statement.setObject(2, revision.map(_.value).orNull)
      statement.setString(3, message.orNull)
      statement.setObject(4, id.value)
      require(statement.executeUpdate() == 1, "Agent session is not active")
    }
  }

  private val findOwnedSql = """
    SELECT id, base_revision_id, base_patch, array_to_json(attempts) AS attempts,
           status, result_revision_id, result_message
    FROM agent_sessions WHERE id = ? AND user_id = ? AND status IS NOT NULL
  """
  def findOwned(connection: Connection, userId: UserId, id: AgentSessionId): IO[Option[StoredAgentSession]] =
    IO.blocking {
      Using.resource(connection.prepareStatement(findOwnedSql)) { statement =>
        statement.setObject(1, id.value)
        statement.setObject(2, userId.value)
        Using.resource(statement.executeQuery()) { rows =>
          Option.when(rows.next())(StoredAgentSession(
            id, RevisionId(rows.getObject("base_revision_id", classOf[UUID])),
            jsonColumn[SynthPatch](rows, "base_patch"), jsonColumn[List[AgentAttempt]](rows, "attempts"),
            readStatus(rows), Option(rows.getObject("result_revision_id", classOf[UUID])).map(RevisionId.apply),
            Option(rows.getString("result_message"))
          ))
        }
      }
    }

  private val listOwnedSql = """
    SELECT id, base_revision_id, goal, status FROM agent_sessions
    WHERE user_id = ? AND patch_id = ? AND status IS NOT NULL ORDER BY created_at DESC, id
  """
  def listOwned(connection: Connection, owner: UserId, patchId: PatchId): IO[List[AgentSessionSummary]] =
    IO.blocking {
      Using.resource(connection.prepareStatement(listOwnedSql)) { statement =>
        statement.setObject(1, owner.value)
        statement.setObject(2, patchId.value)
        Using.resource(statement.executeQuery()) { rows =>
          val result = List.newBuilder[AgentSessionSummary]
          while rows.next() do
            result += AgentSessionSummary(AgentSessionId(rows.getObject("id", classOf[UUID])),
              RevisionId(rows.getObject("base_revision_id", classOf[UUID])),
              Option(rows.getString("goal")), readStatus(rows))
          result.result()
        }
      }
    }

  private def jsonColumn[A: Decoder](rows: ResultSet, field: String): A =
    decode[A](rows.getString(field)).fold(error => throw new IllegalStateException(s"Invalid stored $field", error), identity)

  private def readStatus(rows: ResultSet): AgentStatus =
    AgentStatus.fromString(rows.getString("status")).fold(error => throw new IllegalStateException(error), identity)
