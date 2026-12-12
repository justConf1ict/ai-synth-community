package services.synth

import io.circe.Json
import io.circe.parser.parse
import io.circe.syntax.*
import munit.FunSuite
import scala.compiletime.testing.typeCheckErrors
import services.synth.objects.modulation.EnvelopeSlot
import services.synth.objects.oscillator.{FrameFormat, OscSlot, WavetableId, WavetableSource}
import services.synth.objects.patch.{PatchOp, SynthPatch}
import services.synth.utils.SynthCompiler

class SynthCompilerSuite extends FunSuite:
  private def raw(s: String): Json = parse(s).toOption.get
  private def compileBatch(s: String) =
    PatchOp.decodeBatch(raw(s)).flatMap(SynthCompiler.applyOps(SynthPatch.default, _))

  test("accumulates invalid fields across and within raw operations") {
    val result = PatchOp.decodeBatch(raw("""[
      {"op":"setWtPos","osc":"Z","value":1.2},
      {"op":"setLfoHz","value":0},
      {"op":"connect","source":"oscB","target":"panA","depth":1.1}
    ]"""))
    val diagnostics = result.swap.toOption.get
    val fields = diagnostics.map(_.asJson.hcursor.get[String]("field").toOption.get)
    assertEquals(fields, List("osc", "value", "value", "target", "depth"))
    val rangeError = diagnostics(1).asJson.hcursor
    assertEquals(rangeError.get[Int]("opIndex").toOption, Some(0))
    assert(rangeError.get[String]("expected").toOption.get.contains("0..1"))
    assertEquals(rangeError.get[Double]("actual").toOption, Some(1.2))
  }

  test("FM cycle is checked against both the stored patch and new operations") {
    val (base, _) = compileBatch("""[{"op":"connect","source":"oscB","target":"phaseFmA","depth":0.5}]""").toOption.get
    val back = PatchOp.decodeBatch(raw("""[{"op":"connect","source":"oscA","target":"phaseFmB","depth":0.5}]""")).toOption.get
    val problem = SynthCompiler.applyOps(base, back).swap.toOption.get.head.asJson.hcursor
    assertEquals(problem.get[String]("code").toOption, Some("ModulationCycleDetected"))
    assertEquals(problem.get[List[String]]("cyclePath").toOption, Some(List("A","B","A")))
    assertEquals(problem.get[Int]("opIndex").toOption, Some(0))
    assertEquals(SynthCompiler.validateAndCompile(base).isRight, true)
  }

  test("self-FM has its own diagnostic") {
    val result = compileBatch("""[{"op":"connect","source":"oscA","target":"phaseFmA","depth":0.5}]""")
    assertEquals(result.swap.toOption.get.head.asJson.hcursor.get[String]("code").toOption, Some("SelfFmRoutingError"))
  }

  test("numeric operation values use JSON numbers and both ends of an inclusive range") {
    assert(compileBatch("""[{"op":"setWtPos","osc":"A","value":"0.5"}]""").isLeft)
    assert(compileBatch("""[{"op":"setWtPos","osc":"A","value":1.00000000000000000001}]""").isLeft)
    val (patch, _) = compileBatch("""[
      {"op":"setWtPos","osc":"A","value":0},
      {"op":"setWtPos","osc":"B","value":1},
      {"op":"setWavetable","osc":"A","value":"reed"},
      {"op":"setLevel","osc":"B","value":0.25},
      {"op":"setCutoffHz","value":20000},
      {"op":"setPan","osc":"B","value":-1}
    ]""").toOption.get
    assertEquals(patch.oscA.wtPos.value, 0.0)
    assertEquals(patch.oscB.wtPos.value, 1.0)
    assertEquals(patch.oscA.wavetable, WavetableSource.Builtin(WavetableId.Reed): WavetableSource)
    assertEquals(patch.oscB.level.value, 0.25)
    assertEquals(patch.oscB.pan.value, -1.0)
    assertEquals(patch.filter.cutoffHz.value, 20000.0)
  }

  test("the final candidate is checked after route replacements and clears") {
    val (patch, _) = compileBatch("""[
      {"op":"connect","source":"oscA","target":"phaseFmB","depth":0.5},
      {"op":"connect","source":"oscB","target":"phaseFmA","depth":0.5},
      {"op":"clearRoutes"},
      {"op":"connect","source":"lfo","target":"panA","depth":0.25},
      {"op":"connect","source":"lfo","target":"panA","depth":0.75}
    ]""").toOption.get
    assertEquals(patch.routes.map(_.depth.value), List(0.75))
  }

  test("a slow LFO, wave position, phase modulation and an envelope reach the playable graph") {
    val operations = """[
      {"op":"setLfoHz","value":0.5},
      {"op":"setWtPos","osc":"A","value":0.6},
      {"op":"connect","source":"oscB","target":"phaseFmA","depth":0.4},
      {"op":"connect","source":"lfo","target":"cutoff","depth":0.5}
    ]"""
    val (patch, graph) = compileBatch(operations).toOption.get
    assertEquals(patch.asJson.as[SynthPatch].toOption, Some(patch))
    assertEquals(graph.lfos.map(_.rateHz.value), List(0.5))
    assertEquals(graph.oscA.wtPos.value, 0.6)
    assertEquals(graph.routes.size, 2)
    assertEquals(graph.oscillatorOrder, List(OscSlot.B, OscSlot.A))
    assert(graph.wavetables.nonEmpty)
    assert(graph.wavetables.forall(w => w.frames.size >= 2 && w.frames.distinct.size == w.frames.size))
    assert(graph.wavetables.forall(w => w.frames.map(_.size).distinct.size == 1))
    assert(graph.fmDepthRadiansAtFullScale > 0)
  }

  test("editing only the amplitude release preserves the rest of the sound") {
    val (base, _) = compileBatch("""[
      {"op":"setPitch","osc":"B","value":12},
      {"op":"setResonance","value":0.4},
      {"op":"setLfoShape","value":"triangle"},
      {"op":"setAttack","envelope":"amp","value":0.3},
      {"op":"addEnvelope","envelope":2},
      {"op":"setDecay","envelope":"mod","value":0.7},
      {"op":"setSustain","envelope":"mod","value":0.15},
      {"op":"connect","source":"env2","target":"cutoff","depth":0.8},
      {"op":"connect","source":"oscB","target":"phaseFmA","depth":0.35}
    ]""").toOption.get
    val edit = PatchOp.decodeBatch(raw("""[{"op":"setRelease","envelope":"amp","value":0.02}]""")).toOption.get
    val (changed, graph) = SynthCompiler.applyOps(base, edit).toOption.get
    assertEquals(changed.copy(ampEnvelope = base.ampEnvelope), base)
    assertEquals(changed.ampEnvelope.copy(releaseSeconds = base.ampEnvelope.releaseSeconds), base.ampEnvelope)
    assertEquals(graph.amplitudeEnvelope.releaseSeconds.value, 0.02)
    assertEquals(graph.amplitudeEnvelope.attackSeconds.value, 0.3)
    assertEquals(graph.modEnvelopes(EnvelopeSlot.Mod.Two).decaySeconds.value, 0.7)
    assertEquals(graph.modEnvelopes(EnvelopeSlot.Mod.Two).sustain.value, 0.15)
    assertEquals(graph.oscB.pitch.value, 12)
    assertEquals(graph.resonance.value, 0.4)
    assertEquals(graph.lfos.map(_.shape.wire), List("triangle"))
    assertEquals(graph.routes.map(_.source), List("env2", "oscB"))
    assertEquals(changed.asJson.as[SynthPatch].toOption, Some(changed))
  }

  test("removing a slot cleans its own routes and preserves independent LFO settings") {
    val (patch, graph) = compileBatch("""[
      {"op":"addLfo","lfo":3},
      {"op":"setLfoHz","lfo":3,"value":4},
      {"op":"connect","source":"lfo3","target":"volume","depth":1},
      {"op":"connect","source":"lfo","target":"cutoff","depth":0.5},
      {"op":"removeLfo","lfo":1},
      {"op":"addLfo","lfo":1}
    ]""").toOption.get
    assertEquals(graph.lfos.map(_.slot.number), List(1, 3))
    assertEquals(graph.lfos.last.rateHz.value, 4.0)
    assertEquals(patch.routes.map(_.source), List("lfo3"))
    val (_, empty) = compileBatch("""[{"op":"removeLfo","lfo":1}]""").toOption.get
    assert(empty.lfos.isEmpty)
  }

  test("a batch requiring a missing or occupied LFO identifies the failing operation") {
    val cases = List(
      """{"op":"connect","source":"lfo2","target":"volume","depth":1}""" -> "source",
      """{"op":"setLfoHz","lfo":2,"value":3}""" -> "lfo",
      """{"op":"addLfo","lfo":1}""" -> "lfo",
      """{"op":"removeLfo","lfo":3}""" -> "lfo"
    )
    for (operation, field) <- cases do
      val result = compileBatch(s"""[{"op":"setHold","envelope":"amp","value":0.15},$operation]""")
      val diagnostic = result.swap.toOption.get.head.asJson.hcursor
      assertEquals(diagnostic.get[Int]("opIndex").toOption, Some(1))
      assertEquals(diagnostic.get[String]("field").toOption, Some(field))
  }

  test("all ten LFOs and all four envelopes fit in one patch") {
    val addLfos = (2 to 10).map(i => s"""{"op":"addLfo","lfo":$i}""")
    val addEnvelopes = (2 to 4).map(i => s"""{"op":"addEnvelope","envelope":$i}""")
    val (_, graph) = compileBatch((addLfos ++ addEnvelopes).mkString("[", ",", "]")).toOption.get
    assertEquals(graph.lfos.map(_.slot.number), (1 to 10).toList)
    assertEquals(graph.modEnvelopes.keySet.map(_.number), Set(2, 3, 4))
    assertEquals(graph.amplitudeEnvelope, SynthPatch.default.ampEnvelope)
  }

  test("ENV 1 cannot be removed and inactive envelopes cannot be edited or connected") {
    val errors = typeCheckErrors("""
      import services.synth.objects.modulation.EnvelopeSlot
      import services.synth.objects.patch.PatchOp
      PatchOp.RemoveEnvelope(EnvelopeSlot.Amp)
    """)
    assert(errors.exists(_.message.contains("Mod")), errors.toString)
    for (command, field) <- List(
      """{"op":"removeEnvelope","envelope":1}""" -> "envelope",
      """{"op":"addEnvelope","envelope":1}""" -> "envelope",
      """{"op":"setHold","envelope":3,"value":0.1}""" -> "envelope",
      """{"op":"removeEnvelope","envelope":2}""" -> "envelope",
      """{"op":"connect","source":"env4","target":"cutoff","depth":0.5}""" -> "source",
      """{"op":"connect","source":"env1","target":"cutoff","depth":0.5}""" -> "source"
    ) do
      val error = compileBatch(s"[$command]").swap.toOption.get.head.asJson.hcursor
      assertEquals(error.get[Int]("opIndex").toOption, Some(0))
      assertEquals(error.get[String]("field").toOption, Some(field))
    val duplicate = """{"op":"addEnvelope","envelope":3}"""
    val conflict = compileBatch(s"[$duplicate,$duplicate]").swap.toOption.get.head.asJson.hcursor
    assertEquals(conflict.get[Int]("opIndex").toOption, Some(1))
  }

  test("removing and reusing ENV 2 keeps ENV 4 settings and only clears ENV 2 connections") {
    val (patch, graph) = compileBatch("""[
      {"op":"addEnvelope","envelope":4}, {"op":"addEnvelope","envelope":2},
      {"op":"setHold","envelope":4,"value":0.6}, {"op":"setHold","envelope":2,"value":0.2},
      {"op":"connect","source":"env2","target":"volume","depth":1},
      {"op":"connect","source":"env4","target":"cutoff","depth":0.4},
      {"op":"removeEnvelope","envelope":2}, {"op":"addEnvelope","envelope":2}
    ]""").toOption.get
    assertEquals(graph.modEnvelopes(EnvelopeSlot.Mod.Two).holdSeconds.value, 0.0)
    assertEquals(graph.modEnvelopes(EnvelopeSlot.Mod.Four).holdSeconds.value, 0.6)
    assertEquals(graph.routes.map(_.source), List("env4"))
    val invalidSnapshot = patch.copy(modEnvelopes = Map.empty)
    assert(SynthCompiler.validateAndCompile(invalidSnapshot).isLeft)
  }

  test("a historical batch can edit the formerly fixed ENV 2 without adding it") {
    val oldEnvelope = raw("""{"attackSeconds":0.33,"decaySeconds":0.2,"sustain":0.8,"releaseSeconds":0.4}""")
    val snapshot = SynthPatch.default.asJson.mapObject(_.remove("modEnvelopes").add("modEnvelope", oldEnvelope))
    val base = snapshot.as[SynthPatch].toOption.get
    val operations = raw("""[
      {"op":"setRelease","envelope":"mod","value":0.9},
      {"op":"connect","source":"env2","target":"cutoff","depth":0.5}
    ]""")
    val (_, graph) = PatchOp.decodeBatch(operations).flatMap(SynthCompiler.applyOps(base, _)).toOption.get
    val env2 = graph.modEnvelopes(EnvelopeSlot.Mod.Two)
    assertEquals(env2.attackSeconds.value, 0.33)
    assertEquals(env2.releaseSeconds.value, 0.9)
    assertEquals(graph.routes.map(_.source), List("env2"))
  }
