package services.synth

import io.circe.{Decoder, Encoder, Json}
import io.circe.syntax.*
import java.util.UUID
import munit.FunSuite
import services.agent.objects.{AgentAttempt, AgentSessionId, AgentStatus, AttemptSource, StoredAgentSession}
import services.agent.objects.apiTypes.*
import services.auth.objects.{StoredUser, UserId}
import services.auth.objects.apiTypes.AuthResponse
import services.synth.objects.apiTypes.*
import services.synth.objects.compilation.{CompiledDspGraph, SynthDiagnostic}
import services.synth.objects.formula.WaveFormula
import services.synth.objects.oscillator.{OscSlot, Wavetable}
import services.synth.objects.patch.{PatchId, PatchOp, RevisionId, SynthPatch}
import services.synth.utils.SynthCompiler

final class ApiCodecSuite extends FunSuite:
  private val id = UUID.fromString("c4dbb0e3-5753-4040-b449-79b600432cbc")
  private val patchId = PatchId(id)
  private val revision = RevisionId(id)
  private val session = AgentSessionId(id)
  private val patch = SynthPatch.default
  private val graph = SynthCompiler.validateAndCompile(patch).toOption.get
  private val errors = List(SynthDiagnostic.InvalidField(Some(0), "pan", "[-1, 1]", Json.fromInt(4)))

  private def roundTrip[A: Encoder: Decoder](value: A): Unit =
    val encoded = value.asJson
    val decoded = io.circe.parser.decode[A](encoded.noSpaces).fold(throw _, identity)
    assertEquals(decoded, value)
    assertEquals(decoded.asJson, encoded)

  test("published patch responses round-trip, including computed wavetable frames"):
    roundTrip(PatchSummary(patchId, "Keys", revision))
    roundTrip(PatchDetail(patchId, "Keys", revision, patch, graph))
    roundTrip[MutationResult](MutationResult.Applied(revision, graph))
    roundTrip[MutationResult](MutationResult.Rejected(errors))
    val formula = WaveFormula.parse("sin(x)+0.2*w*sin(2*x)").toOption.get
    val (edited, baked) = SynthCompiler.applyOps(patch,
      List(PatchOp.SetWavetableFormula(OscSlot.A, formula))).toOption.get
    roundTrip(PatchDetail(patchId, "Baked", revision, edited, baked))

  test("agent results preserve their discriminators, attempts and replay payloads"):
    val attempts = List(AgentAttempt(AttemptSource.Submitted, Json.arr(), errors))
    val outcomes = List[AgentOutcome](
      AgentOutcome.Applied(revision, graph), AgentOutcome.Rejected(errors),
      AgentOutcome.ProviderUnavailable("unavailable"), AgentOutcome.RevisionConflict)
    for outcome <- outcomes do
      roundTrip(AgentSessionSummary(session, revision, Some("warm"), outcome.status))
      roundTrip(AgentStepResponse(session, revision, attempts, outcome))
    roundTrip(StoredAgentSession(session, revision, patch, attempts, AgentStatus.Rejected, None, None))
    val replay = ReplayAttempt(AttemptSource.Submitted, Json.arr(), Nil, errors, Some(graph))
    roundTrip(AgentReplayResponse(session, revision, AgentStatus.Applied, Some(revision), None, List(replay), true))

  test("a graph is decoded only if it agrees with what the compiler would produce"):
    for delta <- List(
      Json.obj("schemaVersion" -> 4.asJson), Json.obj("oscillatorOrder" -> Json.arr()),
      Json.obj("fmDepthRadiansAtFullScale" -> 0.asJson), Json.obj("wavetables" -> Json.arr())
    ) do assert(graph.asJson.deepMerge(delta).as[CompiledDspGraph].isLeft)
    val forged = graph.wavetables.head.asJson.deepMerge(Json.obj("frames" -> Json.arr()))
    assert(forged.as[Wavetable].isLeft)
    val wrong = PatchDetail(patchId, "Mismatch", revision, patch, graph).asJson
      .deepMerge(Json.obj("patch" -> Json.obj("oscA" -> Json.obj("level" -> 0.82.asJson))))
    assert(wrong.as[PatchDetail].isLeft)

  test("unknown response kinds and incomplete successes fail to decode"):
    for status <- List("unknown", "applied") do
      val payload = Json.obj("status" -> status.asJson)
      assert(payload.as[AgentOutcome].isLeft)
      assert(payload.as[MutationResult].isLeft)

  test("public authentication responses have no database credential fields"):
    val response = AuthResponse(UserId(id), "reader", "example-session")
    roundTrip(response)
    assertEquals(response.asJson.asObject.get.keys.toSet, Set("userId", "username", "userToken"))
    summon[scala.util.NotGiven[Encoder[StoredUser]]]
    summon[scala.util.NotGiven[Decoder[StoredUser]]]
    assert(!response.asJson.noSpaces.contains("password"))
