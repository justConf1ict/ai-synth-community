package services.synth

import io.circe.parser.parse
import munit.FunSuite
import services.synth.objects.compilation.SynthDiagnostic.InvalidField
import services.synth.objects.lfo.{LfoMode, LfoShape, LfoSlot}
import services.synth.objects.modulation.EnvelopeSlot
import services.synth.objects.patch.PatchOp

class PatchOpDecoderSuite extends FunSuite:
  private def decode(json: String) = PatchOp.decodeBatch(parse(json).toOption.get)

  test("accept pitch in semitones, resonance, LFO shape and a single ADSR stage") {
    val ops = decode("""[
      {"op":"setPitch","osc":"B","value":12},
      {"op":"setResonance","value":0.3},
      {"op":"setLfoShape","value":"triangle"},
      {"op":"setRelease","envelope":"amp","value":0.12},
      {"op":"setSustain","envelope":"mod","value":0.4}
    ]""").toOption.get
    assertEquals(ops.size, 5)
    assertEquals(ops(2), PatchOp.SetLfoShape(LfoSlot.One, LfoShape.Triangle))
    ops(3) match
      case PatchOp.SetRelease(EnvelopeSlot.Amp, seconds) => assertEquals(seconds.value, 0.12)
      case other => fail(s"unexpected command $other")
  }

  test("time, sustain, selector, pitch and LFO shape each report their invalid field") {
    val result = decode("""[
      {"op":"setAttack","envelope":"amp","value":-1},
      {"op":"setSustain","envelope":"other","value":1.1},
      {"op":"setPitch","osc":"B","value":12.5},
      {"op":"setLfoShape","value":"unknown"}
    ]""")
    val fields = result.swap.toOption.get.collect { case InvalidField(index, name, _, _) => (index, name) }
    assertEquals(fields, List(Some(0) -> "value", Some(1) -> "envelope", Some(1) -> "value",
      Some(2) -> "value", Some(3) -> "value"))
  }

  test("agent example draws two peaks and connects the new one-shot slot to volume") {
    val raw = PatchOp.toolSpec.hcursor.downField("twoPeakVolumeExample").focus.get
    val ops = PatchOp.decodeBatch(raw).toOption.get
    assertEquals(ops.head, PatchOp.AddLfo(LfoSlot.Two))
    assertEquals(ops(1), PatchOp.SetLfoMode(LfoSlot.Two, LfoMode.OneShot))
    ops(3) match
      case PatchOp.SetLfoShape(LfoSlot.Two, LfoShape.Custom(points)) => assertEquals(points.length, 5)
      case other => fail(s"unexpected shape $other")
    ops.last match
      case PatchOp.Connect(r) => assertEquals((r.source, r.target), ("lfo2", "volume"))
      case other => fail(s"unexpected route $other")
  }

  test("invalid LFO slots and curve coordinates report the exact operation and value") {
    val errors = decode("""[
      {"op":"addLfo"},
      {"op":"setLfoMode","lfo":11,"value":"loop"},
      {"op":"setLfoHz","lfo":null,"value":2},
      {"op":"setLfoShape","lfo":2,"value":{"points":[{"x":0,"y":0},{"x":1,"y":1.2}]}},
      {"op":"setHold","envelope":"amp","value":-1}
    ]""").swap.toOption.get.collect { case InvalidField(index, field, _, raw) => (index, field, raw.noSpaces) }
    assertEquals(errors, List((Some(0), "lfo", "null"), (Some(1), "lfo", "11"), (Some(2), "lfo", "null"),
      (Some(3), "value.points[1].y", "1.2"), (Some(4), "value", "-1")))
  }

  test("env2 can reach cutoff and oscillator audio can only reach phase") {
    val control = decode("""[{"op":"connect","source":"env2","target":"cutoff","depth":0.7}]""")
    assert(control.isRight)
    val bad = decode("""[{"op":"connect","source":"oscB","target":"cutoff","depth":0.7}]""")
    assert(bad.isLeft)
  }

  test("tool spec publishes exact editable and assignable slot numbers") {
    val operations = PatchOp.toolSpec.hcursor.downField("operations")
    assertEquals(operations.downField("addLfo").get[List[Int]]("lfo").toOption, Some((1 to 10).toList))
    assertEquals(operations.downField("setHold").get[List[Int]]("envelope").toOption, Some(List(1, 2, 3, 4)))
    assertEquals(operations.downField("addEnvelope").get[List[Int]]("envelope").toOption, Some(List(2, 3, 4)))
    val sources = operations.downField("connect").get[List[String]]("source").toOption.get
    assertEquals(sources.filter(_.startsWith("env")), List("env2", "env3", "env4"))
    assert(sources.contains("lfo10"))
    assertEquals(decode("""[{"op":"addLfo","lfo":10}]""").toOption, Some(List(PatchOp.AddLfo(LfoSlot.Ten))))
    val example = PatchOp.toolSpec.hcursor.downField("filterEnvelopeExample").focus.get
    val ops = PatchOp.decodeBatch(example).toOption.get
    assertEquals(ops.head, PatchOp.AddEnvelope(EnvelopeSlot.Mod.Four))
    ops.last match
      case PatchOp.Connect(route) => assertEquals((route.source, route.target), ("env4", "cutoff"))
      case other => fail(s"unexpected route $other")
  }

  test("the primary envelope is editable while creation, removal and routing require a modulation envelope") {
    val errors = decode("""[
      {"op":"setSustain","envelope":1,"value":0.5},
      {"op":"removeEnvelope","envelope":1},
      {"op":"addEnvelope","envelope":"amp"},
      {"op":"removeEnvelope","envelope":5},
      {"op":"connect","source":"env1","target":"volume","depth":1}
    ]""").swap.toOption.get.collect { case InvalidField(index, name, _, _) => (index, name) }
    assertEquals(errors, List(Some(1) -> "envelope", Some(2) -> "envelope", Some(3) -> "envelope", Some(4) -> "source"))
  }
