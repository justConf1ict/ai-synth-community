package services.synth.objects.patch

import io.circe.{Json, JsonObject}
import io.circe.syntax.*
import services.synth.objects.compilation.SynthDiagnostic
import services.synth.objects.formula.WaveFormula
import services.synth.objects.lfo.{LfoMode, LfoShape, LfoSlot}
import services.synth.objects.modulation.{ControlSource, EnvelopeSlot, ModTarget, ModulationRoute}
import services.synth.objects.oscillator.{OscSlot, WavetableId}
import services.synth.objects.parameters.{Bipolar, CutoffHz, LfoHz, Normalized, Seconds, Semitones}
import services.synth.utils.PatchOpDecoder

enum PatchOp:
  case SetWavetable(osc: OscSlot, value: WavetableId)
  case SetWavetableFormula(osc: OscSlot, formula: WaveFormula)
  case SetWtPos(osc: OscSlot, value: Normalized)
  case SetLevel(osc: OscSlot, value: Normalized)
  case SetPan(osc: OscSlot, value: Bipolar)
  case SetPitch(osc: OscSlot, value: Semitones)
  case AddLfo(slot: LfoSlot)
  case RemoveLfo(slot: LfoSlot)
  case SetLfoHz(slot: LfoSlot, value: LfoHz)
  case SetLfoShape(slot: LfoSlot, value: LfoShape)
  case SetLfoMode(slot: LfoSlot, value: LfoMode)
  case SetCutoffHz(value: CutoffHz)
  case SetResonance(value: Normalized)
  case AddEnvelope(slot: EnvelopeSlot.Mod)
  case RemoveEnvelope(slot: EnvelopeSlot.Mod)
  case SetAttack(envelope: EnvelopeSlot, value: Seconds)
  case SetHold(envelope: EnvelopeSlot, value: Seconds)
  case SetDecay(envelope: EnvelopeSlot, value: Seconds)
  case SetSustain(envelope: EnvelopeSlot, value: Normalized)
  case SetRelease(envelope: EnvelopeSlot, value: Seconds)
  case Connect(route: ModulationRoute)
  case ClearRoutes

object PatchOp:
  val maxBatchSize = 64
  def decodeBatch(raw: Json): Either[List[SynthDiagnostic], List[PatchOp]] =
    PatchOpDecoder.decodeBatch(raw)

  private def oscillatorValue(domain: Json): Json =
    Json.obj("osc" -> OscSlot.values.toList.asJson, "value" -> domain)

  private def envelopeValue(domain: String): Json =
    Json.obj("envelope" -> EnvelopeSlot.all.map(_.number).asJson, "value" -> domain.asJson)

  private val modEnvelopeSelector = Json.obj("envelope" -> EnvelopeSlot.Mod.values.toList.map(_.number).asJson)

  private val lfoSelector = JsonObject("lfo" -> LfoSlot.values.toList.map(_.number).asJson)

  private def lfoValue(domain: Json): Json =
    Json.fromJsonObject(lfoSelector.add("value", domain))

  private val operations = JsonObject(
    "setWavetable" -> oscillatorValue(WavetableId.values.toList.asJson),
    "setWavetableFormula" -> Json.obj("osc" -> OscSlot.values.toList.asJson,
      "formula" -> "Expression with x (phase in radians), w (frame position 0..1), pi, numbers, + - * /, parentheses, sin and cos.".asJson),
    "setWtPos" -> oscillatorValue(Normalized.range.asJson),
    "setLevel" -> oscillatorValue(Normalized.range.asJson),
    "setPan" -> oscillatorValue(Bipolar.range.asJson),
    "setPitch" -> oscillatorValue(Semitones.range.asJson),
    "addLfo" -> Json.fromJsonObject(lfoSelector),
    "removeLfo" -> Json.fromJsonObject(lfoSelector),
    "setLfoHz" -> lfoValue(LfoHz.range.asJson),
    "setLfoShape" -> lfoValue(Json.obj("builtins" -> LfoShape.builtins.asJson,
      "custom" -> "{points:[{x,y},...]} with 2..32 points and x/y in 0..1. Start x at 0, increase strictly and end at 1.".asJson)),
    "setLfoMode" -> lfoValue(LfoMode.values.toList.asJson),
    "setCutoffHz" -> Json.obj("value" -> CutoffHz.range.asJson),
    "setResonance" -> Json.obj("value" -> Normalized.range.asJson),
    "addEnvelope" -> modEnvelopeSelector,
    "removeEnvelope" -> modEnvelopeSelector,
    "setAttack" -> envelopeValue(Seconds.range),
    "setHold" -> envelopeValue(Seconds.range),
    "setDecay" -> envelopeValue(Seconds.range),
    "setSustain" -> envelopeValue(Normalized.range),
    "setRelease" -> envelopeValue(Seconds.range),
    "connect" -> Json.obj(
      "source" -> (ControlSource.all.map(_.wire) ++ OscSlot.values.toList.map(s => "osc" + s.wire)).asJson,
      "targetForControl" -> ModTarget.all.asJson,
      "targetForOsc" -> ModTarget.all.collect { case p: ModTarget.PhaseFm => p.wire }.asJson,
      "depth" -> Bipolar.range.asJson),
    "clearRoutes" -> Json.obj()
  )
  val names: List[String] = operations.keys.toList

  val toolSpec: Json = Json.obj(
    "batch" -> s"nonempty array, at most $maxBatchSize operations; all applied atomically".asJson,
    "operations" -> Json.fromJsonObject(operations),
    "rules" -> List("Use an op field equal to one operation name; numeric values are JSON numbers.",
      "connect uses source,target,depth. Reconnecting the same edge replaces its depth.",
      "FM cannot point to the source oscillator or form a cycle.",
      "level is linear gain; FM reads the oscillator before its output level and pan.",
      "A formula is baked once into 17 single-cycle frames, 256 samples per frame. Changing w changes the timbre across frames.",
      "wtPosA and wtPosB accept LFO or modulation envelope sources. Position = clamp(base wtPos + sum(depth * source), 0, 1); LFO is bipolar, envelope unipolar.",
      "setPitch uses integer semitones relative to the played note; resonance is normalized.",
      "A new patch has LFO 1 and ENV 1. ENV 1 always controls note volume and can be edited. ENV 2 through ENV 4 are optional modulation sources.",
      "Use addLfo or addEnvelope before editing or connecting an empty slot. Removing a slot clears only its outgoing routes and preserves other slot numbers.",
      "A oneShot LFO starts on note-on, traverses its shape once and holds its final value. At 2 Hz it takes half a second.",
      "Custom shape x is a fraction of the cycle. Points are joined by straight lines. Connect to volume at depth 1 to multiply the amp envelope by y.",
      "Attack, hold, decay and release use seconds. Hold is time at peak. Sustain is the linear level after decay while the key is held.",
      "Change only requested stages. For a shorter tail, edit ENV 1 release and keep the rest of the patch.").asJson,
    "example" -> Json.arr(
      Json.obj("op" -> "connect".asJson, "source" -> "oscB".asJson, "target" -> "phaseFmA".asJson, "depth" -> 0.35.asJson),
      Json.obj("op" -> "setLfoHz".asJson, "lfo" -> 1.asJson, "value" -> 0.5.asJson),
      Json.obj("op" -> "connect".asJson, "source" -> "lfo1".asJson, "target" -> "cutoff".asJson, "depth" -> 0.5.asJson)),
    "formulaBassExample" -> Json.arr(
      Json.obj("op" -> "setWavetableFormula".asJson, "osc" -> "A".asJson,
        "formula" -> "0.6*sin(x)+0.4*sin(x+4*w*sin(7*x))".asJson),
      Json.obj("op" -> "setWtPos".asJson, "osc" -> "A".asJson, "value" -> 0.5.asJson),
      Json.obj("op" -> "setLfoHz".asJson, "lfo" -> 1.asJson, "value" -> 0.5.asJson),
      Json.obj("op" -> "connect".asJson, "source" -> "lfo1".asJson, "target" -> "wtPosA".asJson, "depth" -> 0.5.asJson)),
    "twoPeakVolumeExample" -> Json.arr(
      Json.obj("op" -> "addLfo".asJson, "lfo" -> 2.asJson),
      Json.obj("op" -> "setLfoMode".asJson, "lfo" -> 2.asJson, "value" -> "oneShot".asJson),
      Json.obj("op" -> "setLfoHz".asJson, "lfo" -> 2.asJson, "value" -> 2.asJson),
      Json.obj("op" -> "setLfoShape".asJson, "lfo" -> 2.asJson, "value" -> Json.obj("points" -> Json.arr(
        point(0, 0), point(0.15, 1), point(0.4, 0.2), point(0.65, 0.8), point(1, 0.4)))),
      Json.obj("op" -> "connect".asJson, "source" -> "lfo2".asJson, "target" -> "volume".asJson, "depth" -> 1.asJson)),
    "shorterTailExample" -> Json.arr(
      Json.obj("op" -> "setRelease".asJson, "envelope" -> 1.asJson, "value" -> 0.08.asJson)),
    "filterEnvelopeExample" -> Json.arr(
      Json.obj("op" -> "addEnvelope".asJson, "envelope" -> 4.asJson),
      Json.obj("op" -> "setAttack".asJson, "envelope" -> 4.asJson, "value" -> 0.25.asJson),
      Json.obj("op" -> "connect".asJson, "source" -> "env4".asJson, "target" -> "cutoff".asJson, "depth" -> 0.5.asJson))
  )

  private def point(x: Double, y: Double): Json = Json.obj("x" -> x.asJson, "y" -> y.asJson)
