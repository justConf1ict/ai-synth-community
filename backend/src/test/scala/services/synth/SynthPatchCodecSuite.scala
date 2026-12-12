package services.synth

import io.circe.parser.{decode, parse}
import io.circe.syntax.*
import munit.FunSuite
import services.synth.objects.lfo.*
import services.synth.objects.modulation.{ControlSource, EnvelopeSlot, ModTarget, ModulationRoute}
import services.synth.objects.parameters.*
import services.synth.objects.patch.*

class SynthPatchCodecSuite extends FunSuite:
  private val legacy =
    """{
      | "oscA":{"wavetable":"basic","wtPos":0.2,"level":0.5,"pan":0},
      | "oscB":{"wavetable":"reed","wtPos":0.3,"level":0.1,"pan":-0.5},
      | "lfoHz":4.5,"cutoffHz":3200,"routes":[]
      |}""".stripMargin

  test("legacy patch keeps its sound when read with the new model") {
    val patch = decode[SynthPatch](legacy).fold(throw _, identity)
    assertEquals(patch.lfos.map(_.slot), List(LfoSlot.One))
    assertEquals(patch.lfos.head.rateHz.value, 4.5)
    assertEquals(patch.lfos.head.shape, LfoShape.Sine)
    assertEquals(patch.lfos.head.mode, LfoMode.Loop)
    assertEquals(patch.filter.cutoffHz.value, 3200.0)
    assertEquals(patch.filter.resonance, Normalized.zero)
    assertEquals(patch.oscA.pitch.value, 0)
    assertEquals(patch.oscB.pan.value, -0.5)
    assertEquals(patch.ampEnvelope, Adsr.default)
    assertEquals(patch.modEnvelopes, Map[EnvelopeSlot.Mod, Adsr](EnvelopeSlot.Mod.Two -> Adsr.default))
  }

  test("a custom historical amplitude envelope is preserved") {
    val envelope = parse("""{"attackSeconds":1,"decaySeconds":2,"sustain":0.75,"releaseSeconds":3}""").fold(throw _, identity)
    val raw = parse(legacy).fold(throw _, identity).mapObject(_.add("amplitudeEnvelope", envelope))
    val amp = raw.as[SynthPatch].fold(throw _, identity).ampEnvelope
    assertEquals(List(amp.attackSeconds.value, amp.decaySeconds.value, amp.sustain.value, amp.releaseSeconds.value),
      List(1.0, 2.0, 0.75, 3.0))
  }

  test("version 2 preserves an edited single LFO and re-encodes a stable first slot") {
    val savedLfo = parse("""{"rateHz":7,"shape":"square"}""").fold(throw _, identity)
    val old = SynthPatch.default.asJson.mapObject(_.remove("lfos").add("lfo", savedLfo)
      .remove("modEnvelopes").add("modEnvelope", Adsr.default.asJson))
    val patch = old.as[SynthPatch].fold(throw _, identity)
    assertEquals(patch.lfos, List(Lfo.default.copy(rateHz = LfoHz.from(7).toOption.get, shape = LfoShape.Square)))
    assertEquals(patch.modEnvelopes(EnvelopeSlot.Mod.Two), Adsr.default)
    assertEquals(patch.asJson.as[SynthPatch], Right(patch))
    assert(!patch.asJson.hcursor.downField("lfo").succeeded)
  }

  test("version 3 keeps edited and unconnected ENV 2 values as well as outgoing routes") {
    val env = Adsr.default.copy(sustain = Normalized.from(0.17).toOption.get)
    val edge = ModulationRoute.ControlRoute(ControlSource.ModEnvelope(EnvelopeSlot.Mod.Two), ModTarget.Cutoff, Bipolar.zero)
    for routes <- List(Nil, List[ModulationRoute](edge)) do
      val old = SynthPatch.default.copy(routes = routes).asJson.mapObject(
        _.remove("modEnvelopes").add("modEnvelope", env.asJson))
      val restored = old.as[SynthPatch].fold(throw _, identity)
      assertEquals(restored.modEnvelopes.get(EnvelopeSlot.Mod.Two), Some(env))
      assertEquals(restored.routes, routes)
      assertEquals(restored.asJson.as[SynthPatch], Right(restored))
  }

  test("a new patch round-trips independent envelopes, filter, pitch and LFO") {
    val base = SynthPatch.default
    val attack = Seconds.from(4).toOption.get
    val longAttack = base.ampEnvelope.copy(attackSeconds = attack)
    val pitch = Semitones.from(12).toOption.get
    val patch = base.copy(
      oscB = base.oscB.copy(pitch = pitch),
      ampEnvelope = longAttack,
      modEnvelopes = Map(EnvelopeSlot.Mod.Four -> Adsr.default),
      filter = base.filter.copy(resonance = Normalized.half),
      lfos = List(Lfo.default.copy(shape = LfoShape.Triangle), Lfo.defaultFor(LfoSlot.Three))
    )
    assertEquals(patch.asJson.as[SynthPatch], Right(patch))
    assertNotEquals(patch.ampEnvelope, patch.modEnvelopes(EnvelopeSlot.Mod.Four))
    assertEquals(base.modEnvelopes.size, 0)
    val missingEnvelope = patch.asJson.mapObject(_.remove("ampEnvelope"))
    assert(missingEnvelope.as[SynthPatch].isLeft)
    assert(patch.asJson.mapObject(_.remove("modEnvelopes")).as[SynthPatch].isLeft)
    for key <- List("env1", "env5", "mod", "2") do
      val bad = io.circe.Json.obj(key -> Adsr.default.asJson)
      assert(patch.asJson.mapObject(_.add("modEnvelopes", bad)).as[SynthPatch].isLeft)
    val missingPitch = patch.asJson.hcursor.downField("oscA").downField("pitch").delete.top.get
    assert(missingPitch.as[SynthPatch].isLeft)
  }

  test("empty slots, disjoint slots and freehand curves persist; duplicate and invalid slots are rejected") {
    val base = SynthPatch.default
    assertEquals(base.copy(lfos = Nil).asJson.as[SynthPatch].map(_.lfos), Right(Nil))
    val shape = decode[LfoShape]("""{"points":[{"x":0,"y":0.5},{"x":0.2,"y":0},{"x":1,"y":1}]}""").fold(throw _, identity)
    val custom = Lfo.defaultFor(LfoSlot.Four).copy(shape = shape, mode = LfoMode.OneShot)
    val patch = base.copy(lfos = List(custom))
    assertEquals(patch.asJson.as[SynthPatch], Right(patch))
    assert(base.copy(lfos = List(custom, custom)).asJson.as[SynthPatch].isLeft)
    assertEquals(decode[LfoSlot]("10"), Right(LfoSlot.Ten))
    List("0", "11", "1.5", "\"2\"").foreach(raw => assert(decode[LfoSlot](raw).isLeft))
  }

  test("custom curve geometry requires a bounded point count, complete endpoints and ascending x") {
    val malformed = List(
      """[]""",
      """[{"x":0,"y":0}]""",
      """[{"x":0.1,"y":0},{"x":1,"y":0}]""",
      """[{"x":0,"y":0},{"x":0.9,"y":1}]""",
      """[{"x":0,"y":0},{"x":0.5,"y":1},{"x":0.5,"y":0},{"x":1,"y":0}]""",
      """[{"x":0,"y":0},{"x":1,"y":1.01}]""",
      List.fill(33)("""{"x":0,"y":0}""").mkString("[", ",", "]"))
    malformed.foreach(points => assert(decode[LfoShape](s"""{"points":$points}""").isLeft))
    val maximum = (0 to 31).map(i => s"""{"x":${i / 31.0},"y":0.5}""").mkString("[", ",", "]")
    assert(decode[LfoShape](s"""{"points":$maximum}""").isRight)
  }

  test("duration and relative pitch reject invalid external values") {
    List("-0.1", "60.00000000000000001", "\"1\"").foreach(value => assert(decode[Seconds](value).isLeft))
    List("-49", "49", "1.5", "\"2\"").foreach(value => assert(decode[Semitones](value).isLeft))
    assertEquals(decode[Semitones]("-48").map(_.value), Right(-48))
    assertEquals(decode[Seconds]("60").map(_.value), Right(60.0))
    assertEquals(decode[Seconds]("0").map(_.value), Right(0.0))
  }
