package services.agent

import cats.effect.IO
import cats.effect.unsafe.implicits.global
import io.circe.Json
import munit.FunSuite
import services.synth.objects.compilation.SynthDiagnostic
import services.synth.objects.patch.PatchOp
import services.agent.objects.*
import services.agent.utils.{AgentDesign, ModelClient}
import services.synth.objects.apiTypes.MutationResult

final class AgentDesignSuite extends FunSuite:
  private val invalid = Json.arr(Json.fromInt(2))
  private val diagnostic = SynthDiagnostic.InvalidField(Some(0), "wtPos", "[0, 1]", Json.fromInt(2))

  test("persist submitted diagnostics before one repair, including a rejected repair"):
    val events = scala.collection.mutable.ListBuffer.empty[String]
    val result = AgentDesign.run(
      Some(invalid), true,
      previous => IO {
        assertEquals(previous.map(_.diagnostics), Some(List(diagnostic)))
        events += "generate"
        Right(invalid)
      },
      _ => IO.pure(MutationResult.Rejected(List(diagnostic))),
      attempt => IO { events += ("record:" + attempt.source.wire); () }
    ).unsafeRunSync()
    assertEquals(events.toList, List("record:submitted", "generate", "record:model"))
    assertEquals(result._1.size, 2)
    assertEquals(result._2.status, AgentStatus.Rejected)

  test("offline structured operations need no provider"):
    val (attempts, result) = AgentDesign.run(
      Some(invalid), false,
      _ => IO.raiseError(new AssertionError("unexpected model call")),
      _ => IO.pure(MutationResult.Rejected(List(diagnostic))), _ => IO.unit
    ).unsafeRunSync()
    assertEquals(attempts.map(_.operations), List(invalid))
    assertEquals(result.status, AgentStatus.Rejected)

  test("provider failure after rejection still returns the recorded attempt"):
    val (attempts, result) = AgentDesign.run(
      Some(invalid), true, _ => IO.pure(Left("offline")),
      _ => IO.pure(MutationResult.Rejected(List(diagnostic))), _ => IO.unit
    ).unsafeRunSync()
    assertEquals(attempts.flatMap(_.diagnostics), List(diagnostic))
    assertEquals(result.status, AgentStatus.ProviderUnavailable)

  test("malformed model content survives as input for diagnostics and replay"):
    val text = "I could not produce JSON."
    val raw = ModelClient.extractOperations(text)
    assertEquals(raw, Json.fromString(text))
    assert(PatchOp.decodeBatch(raw).isLeft)

  test("unwrapping a model completion preserves invalid individual operations"):
    val raw = ModelClient.extractOperations("""{"operations":[{"op":"setWtPos","osc":"A","value":1.2},null]}""")
    assertEquals(raw.asArray.map(_.length), Some(2))
    assertEquals(PatchOp.decodeBatch(raw).left.toOption.map(_.size), Some(2))
