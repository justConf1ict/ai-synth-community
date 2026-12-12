package services.synth.utils

import cats.data.ValidatedNel
import cats.syntax.all.*
import io.circe.{CursorOp, Decoder, Json}
import io.circe.syntax.*
import services.synth.objects.compilation.SynthDiagnostic
import services.synth.objects.formula.WaveFormula
import services.synth.objects.lfo.{LfoMode, LfoShape, LfoSlot}
import services.synth.objects.modulation.{ControlSource, EnvelopeSlot, ModTarget, ModulationRoute}
import services.synth.objects.oscillator.{OscSlot, WavetableId}
import services.synth.objects.parameters.{Bipolar, CutoffHz, LfoHz, Normalized, Seconds, Semitones}
import services.synth.objects.patch.PatchOp
import services.synth.objects.compilation.SynthDiagnostic.*

private[synth] object PatchOpDecoder:
  private type Checked[A] = ValidatedNel[SynthDiagnostic, A]

  private[synth] def decodeBatch(raw: Json): Either[List[SynthDiagnostic], List[PatchOp]] =
    raw.asArray match
      case None => Left(List(InvalidField(None, "operations", "array", raw)))
      case Some(ops) if ops.isEmpty || ops.size > PatchOp.maxBatchSize =>
        Left(List(InvalidField(None, "operations", s"1..${PatchOp.maxBatchSize} operations", ops.size.asJson)))
      case Some(ops) =>
        ops.toList.zipWithIndex.traverse { case (op, index) => decode(op, index) }.toEither.leftMap(_.toList)

  private def decode(raw: Json, index: Int): Checked[PatchOp] =
    def value(key: String): Json = raw.hcursor.downField(key).focus.getOrElse(Json.Null)
    def bad[A](key: String, expected: String): Checked[A] =
      InvalidField(Some(index), key, expected, value(key)).invalidNel
    def field[A: Decoder](key: String, expected: String): Checked[A] =
      raw.hcursor.get[A](key).fold(_ => bad(key, expected), _.validNel)
    def osc = field[OscSlot]("osc", "A | B")
    def envelope = field[EnvelopeSlot]("envelope", "integer 1..4")
    def modEnvelope = field[EnvelopeSlot.Mod]("envelope", "integer 2..4 (optional modulation envelope)")
    def seconds = field[Seconds]("value", Seconds.range)
    def lfo = field[LfoSlot]("lfo", LfoSlot.range)
    def lfoOrFirst: Checked[LfoSlot] =
      if raw.hcursor.downField("lfo").succeeded then lfo else LfoSlot.One.validNel
    def shape: Checked[LfoShape] =
      raw.hcursor.get[LfoShape]("value") match
        case Right(decoded) => decoded.validNel
        case Left(error) =>
          val path = CursorOp.opsToPath(error.history).stripPrefix(".")
          val actual = raw.hcursor.replay(error.history).focus.getOrElse(Json.Null)
          InvalidField(Some(index), path, error.message, actual).invalidNel
    def routeBuilder: Checked[Bipolar => ModulationRoute] =
      val sourceNames = (OscSlot.values.toList.map(s => "osc" + s.wire) ++ ControlSource.all.map(_.wire)).mkString(" | ")
      val source: Checked[Either[OscSlot, ControlSource]] = field[String]("source", sourceNames).andThen { name =>
        ControlSource.fromString(name) match
          case Right(control) => Right(control).validNel
          case Left(_) =>
            OscSlot.values.find(slot => name == "osc" + slot.wire) match
              case Some(slot) => Left(slot).validNel
              case None => bad("source", sourceNames)
      }
      val target = field[ModTarget]("target", ModTarget.all.map(_.wire).mkString(" | "))
      (source, target).tupled.andThen {
        case (Right(control), port) =>
          ((amount: Bipolar) => ModulationRoute.ControlRoute(control, port, amount)).validNel
        case (Left(slot), port: ModTarget.PhaseFm) =>
          ((amount: Bipolar) => ModulationRoute.AudioRoute(slot, port, amount)).validNel
        case (Left(slot), port) => AudioRateRouteForbidden(Some(index), "osc" + slot.wire, port.wire).invalidNel
      }
    if !raw.isObject then InvalidField(Some(index), "operation", "object", raw).invalidNel
    else field[String]("op", PatchOp.names.mkString(" | ")).andThen {
      case "setWavetable" => (osc, field[WavetableId]("value", WavetableId.values.map(_.wire).mkString(" | "))).mapN(PatchOp.SetWavetable.apply)
      case "setWavetableFormula" =>
        val formula = field[String]("formula", "mathematical expression").andThen { source =>
          WaveFormula.parse(source) match
            case Right(checked) => checked.validNel
            case Left(problem) => bad[WaveFormula]("formula", problem)
        }
        (osc, formula).mapN(PatchOp.SetWavetableFormula.apply)
      case "setWtPos" => (osc, field[Normalized]("value", Normalized.range)).mapN(PatchOp.SetWtPos.apply)
      case "setLevel" => (osc, field[Normalized]("value", Normalized.range)).mapN(PatchOp.SetLevel.apply)
      case "setPan" => (osc, field[Bipolar]("value", Bipolar.range)).mapN(PatchOp.SetPan.apply)
      case "setPitch" => (osc, field[Semitones]("value", Semitones.range)).mapN(PatchOp.SetPitch.apply)
      case "addLfo" => lfo.map(PatchOp.AddLfo.apply)
      case "removeLfo" => lfo.map(PatchOp.RemoveLfo.apply)
      case "setLfoHz" => (lfoOrFirst, field[LfoHz]("value", LfoHz.range)).mapN(PatchOp.SetLfoHz.apply)
      case "setLfoShape" => (lfoOrFirst, shape).mapN(PatchOp.SetLfoShape.apply)
      case "setLfoMode" => (lfo, field[LfoMode]("value", "loop | oneShot")).mapN(PatchOp.SetLfoMode.apply)
      case "setCutoffHz" => field[CutoffHz]("value", CutoffHz.range).map(PatchOp.SetCutoffHz.apply)
      case "setResonance" => field[Normalized]("value", Normalized.range).map(PatchOp.SetResonance.apply)
      case "addEnvelope" => modEnvelope.map(PatchOp.AddEnvelope.apply)
      case "removeEnvelope" => modEnvelope.map(PatchOp.RemoveEnvelope.apply)
      case "setAttack" => (envelope, seconds).mapN(PatchOp.SetAttack.apply)
      case "setHold" => (envelope, seconds).mapN(PatchOp.SetHold.apply)
      case "setDecay" => (envelope, seconds).mapN(PatchOp.SetDecay.apply)
      case "setSustain" => (envelope, field[Normalized]("value", Normalized.range)).mapN(PatchOp.SetSustain.apply)
      case "setRelease" => (envelope, seconds).mapN(PatchOp.SetRelease.apply)
      case "connect" => (routeBuilder, field[Bipolar]("depth", Bipolar.range)).mapN((build, depth) => PatchOp.Connect(build(depth)))
      case "clearRoutes" => PatchOp.ClearRoutes.validNel
      case _ => bad("op", PatchOp.names.mkString(" | "))
    }
