package services.synth

import io.circe.parser.parse
import io.circe.syntax.*
import munit.FunSuite
import scala.compiletime.testing.typeCheckErrors
import services.synth.objects.lfo.LfoSlot
import services.synth.objects.modulation.*
import services.synth.objects.oscillator.OscSlot
import services.synth.objects.parameters.Bipolar
import services.synth.objects.patch.Adsr

class ModulationRouteSuite extends FunSuite:
  test("phase accepts an oscillator or a control source; pan accepts only a control source"):
    val phase = ModTarget.PhaseFm(OscSlot.A)
    val audio = ModulationRoute.AudioRoute(OscSlot.B, phase, Bipolar.zero)
    val env = ModulationRoute.ControlRoute(ControlSource.ModEnvelope(EnvelopeSlot.Mod.Two), phase, Bipolar.zero)
    val pan = ModulationRoute.ControlRoute(ControlSource.Lfo(LfoSlot.One), ModTarget.Pan(OscSlot.A), Bipolar.zero)
    assertEquals(audio.target, env.target)
    assertEquals(pan.target, "panA")
    val errors = typeCheckErrors("""
      import services.synth.objects.modulation.*
      import services.synth.objects.oscillator.OscSlot
      import services.synth.objects.parameters.Bipolar
      ModulationRoute.AudioRoute(OscSlot.B, ModTarget.Pan(OscSlot.A), Bipolar.zero)
    """)
    assert(errors.exists(_.message.contains("PhaseFm")), errors.toString)

  test("all control sources round-trip, including volume and both uses of the same phase port"):
    val controls = (1 to 10).map(n => s"lfo$n") ++ (2 to 4).map(n => s"env$n")
    val cases = controls.flatMap(source => ModTarget.all.map(target => (source, target.wire))) ++
      List("oscA" -> "phaseFmB", "oscB" -> "phaseFmA")
    for (source, target) <- cases do
      val json = parse(s"""{"source":"$source","target":"$target","depth":0.5}""").toOption.get
      val route = json.as[ModulationRoute].toOption.get
      assertEquals(route.asJson, json)

  test("the legacy lfo name resolves to the same first slot as lfo1"):
    def route(source: String) =
      parse(s"""{"source":"$source","target":"cutoff","depth":0.5}""").toOption.get.as[ModulationRoute].toOption.get
    assertEquals(route("lfo"), route("lfo1"))
    assertEquals(route("lfo").source, "lfo1")

  test("external oscillator signals only reach phase FM and unknown slots fail decoding"):
    for (source, target) <- List(("oscB", "panA"), ("oscB", "volume"), ("oscB", "cutoff"), ("lfo11", "volume"), ("env5", "cutoff"), ("env1", "volume"), ("lfo", "missing")) do
      val json = parse(s"""{"source":"$source","target":"$target","depth":0.5}""").toOption.get
      assert(json.as[ModulationRoute].isLeft)

  test("the fixed amplitude envelope cannot be constructed as an assignable source"):
    val errors = typeCheckErrors("""
      import services.synth.objects.modulation.*
      ControlSource.ModEnvelope(EnvelopeSlot.Amp)
    """)
    assert(errors.exists(_.message.contains("EnvelopeSlot.Mod")), errors.toString)

  test("old envelopes hold for zero seconds and new hold values obey duration bounds"):
    val old = parse("""{"attackSeconds":0.1,"decaySeconds":0.2,"sustain":0.6,"releaseSeconds":0.3}""").toOption.get
    assertEquals(old.as[Adsr].toOption.get.holdSeconds.value, 0.0)
    def decodeWithHold(value: io.circe.Json) = old.mapObject(_.add("holdSeconds", value)).as[Adsr]
    assertEquals(decodeWithHold(0.5.asJson).toOption.get.holdSeconds.value, 0.5)
    assert(decodeWithHold(61.asJson).isLeft)
    assert(decodeWithHold(io.circe.Json.Null).isLeft)
