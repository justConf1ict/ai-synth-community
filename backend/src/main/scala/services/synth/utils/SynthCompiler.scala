package services.synth.utils

import io.circe.syntax.*
import services.synth.objects.compilation.{CompiledDspGraph, SynthDiagnostic}
import services.synth.objects.lfo.{Lfo, LfoShape, LfoSlot}
import services.synth.objects.oscillator.{OscSlot, Oscillator, Wavetable, WavetableSource}
import services.synth.objects.patch.{Adsr, Filter, PatchOp, SynthPatch}
import services.synth.objects.modulation.ModulationRoute.{AudioRoute, ControlRoute}
import services.synth.objects.modulation.{ControlSource, EnvelopeSlot}
import services.synth.objects.compilation.SynthDiagnostic.*

private[synth] object SynthCompiler:
  private[synth] def applyOps(
    patch: SynthPatch, ops: List[PatchOp]
  ): Either[List[SynthDiagnostic], (SynthPatch, CompiledDspGraph)] =
    val indexed = ops.zipWithIndex
    val candidate = indexed.foldLeft[Either[SynthDiagnostic, SynthPatch]](Right(patch)) {
      case (result, (op, index)) => result.flatMap(applyOp(_, op, index))
    }
    val editedEdges = indexed.collect { case (PatchOp.Connect(route), index) =>
      (route.source, route.target) -> index
    }.toMap
    candidate.left.map(List(_)).flatMap(p => compile(p, editedEdges).map(p -> _))

  private[synth] def validateAndCompile(patch: SynthPatch): Either[List[SynthDiagnostic], CompiledDspGraph] =
    compile(patch, Map.empty)

  /** Recheck computed fields, oscillator order and routing before trusting a serialized graph. */
  private[synth] def checkDecodedGraph(graph: CompiledDspGraph): Either[String, CompiledDspGraph] =
    val patch = SynthPatch(graph.oscA, graph.oscB, Filter(graph.cutoffHz, graph.resonance),
      graph.amplitudeEnvelope, graph.modEnvelopes, graph.lfos, graph.routes)
    Either.cond(validateAndCompile(patch).contains(graph), graph, "Inconsistent or unsupported DSP graph")

  private def sourceActive(patch: SynthPatch, source: ControlSource): Boolean = source match
    case ControlSource.Lfo(slot) => patch.lfos.exists(_.slot == slot)
    case ControlSource.ModEnvelope(slot) => patch.modEnvelopes.contains(slot)

  private def applyOp(patch: SynthPatch, op: PatchOp, index: Int): Either[SynthDiagnostic, SynthPatch] =
    def edit(slot: OscSlot)(change: Oscillator => Oscillator) = slot match
      case OscSlot.A => Right(patch.copy(oscA = change(patch.oscA)))
      case OscSlot.B => Right(patch.copy(oscB = change(patch.oscB)))

    def activeEnvelope(slot: EnvelopeSlot.Mod) = patch.modEnvelopes.get(slot)
      .toRight(InvalidField(Some(index), "envelope", "active envelope slot; add it first", slot.number.asJson))

    def editEnvelope(slot: EnvelopeSlot)(change: Adsr => Adsr) = slot match
      case EnvelopeSlot.Amp => Right(patch.copy(ampEnvelope = change(patch.ampEnvelope)))
      case mod: EnvelopeSlot.Mod => activeEnvelope(mod).map { envelope =>
        patch.copy(modEnvelopes = patch.modEnvelopes.updated(mod, change(envelope)))
      }

    def active(slot: LfoSlot) = patch.lfos.zipWithIndex.find(_._1.slot == slot)
      .toRight(InvalidField(Some(index), "lfo", "active LFO slot; add it first", slot.number.asJson))
    def editLfo(slot: LfoSlot)(change: Lfo => Lfo) =
      active(slot).map { (current, position) => patch.copy(lfos = patch.lfos.updated(position, change(current))) }

    op match
      case PatchOp.SetWavetable(slot, value) => edit(slot)(_.copy(wavetable = WavetableSource.Builtin(value)))
      case PatchOp.SetWavetableFormula(slot, formula) => edit(slot)(_.copy(wavetable = WavetableSource.Formula(formula)))
      case PatchOp.SetWtPos(slot, value) => edit(slot)(_.copy(wtPos = value))
      case PatchOp.SetLevel(slot, value) => edit(slot)(_.copy(level = value))
      case PatchOp.SetPan(slot, value) => edit(slot)(_.copy(pan = value))
      case PatchOp.SetPitch(slot, value) => edit(slot)(_.copy(pitch = value))
      case PatchOp.AddLfo(slot) =>
        Either.cond(!patch.lfos.exists(_.slot == slot),
          patch.copy(lfos = (patch.lfos :+ Lfo.defaultFor(slot)).sortBy(_.slot.number)),
          InvalidField(Some(index), "lfo", "unused LFO slot", slot.number.asJson))
      case PatchOp.RemoveLfo(slot) => active(slot).map { _ =>
        patch.copy(lfos = patch.lfos.filterNot(_.slot == slot), routes = patch.routes.filterNot(_.source == slot.wire))
      }
      case PatchOp.SetLfoHz(slot, value) => editLfo(slot)(_.copy(rateHz = value))
      case PatchOp.SetLfoShape(slot, value) => editLfo(slot)(_.copy(shape = value))
      case PatchOp.SetLfoMode(slot, value) => editLfo(slot)(_.copy(mode = value))
      case PatchOp.SetCutoffHz(value) => Right(patch.copy(filter = patch.filter.copy(cutoffHz = value)))
      case PatchOp.SetResonance(value) => Right(patch.copy(filter = patch.filter.copy(resonance = value)))
      case PatchOp.AddEnvelope(slot) =>
        Either.cond(!patch.modEnvelopes.contains(slot),
          patch.copy(modEnvelopes = patch.modEnvelopes.updated(slot, Adsr.default)),
          InvalidField(Some(index), "envelope", "unused modulation envelope slot", slot.number.asJson))
      case PatchOp.RemoveEnvelope(slot) => activeEnvelope(slot).map { _ =>
        patch.copy(modEnvelopes = patch.modEnvelopes - slot, routes = patch.routes.filterNot(_.source == slot.wire))
      }
      case PatchOp.SetAttack(slot, value) => editEnvelope(slot)(_.copy(attackSeconds = value))
      case PatchOp.SetHold(slot, value) => editEnvelope(slot)(_.copy(holdSeconds = value))
      case PatchOp.SetDecay(slot, value) => editEnvelope(slot)(_.copy(decaySeconds = value))
      case PatchOp.SetSustain(slot, value) => editEnvelope(slot)(_.copy(sustain = value))
      case PatchOp.SetRelease(slot, value) => editEnvelope(slot)(_.copy(releaseSeconds = value))
      case PatchOp.Connect(route @ ControlRoute(source, _, _)) if !sourceActive(patch, source) =>
        Left(InvalidField(Some(index), "source", "active modulation source; add it first", route.source.asJson))
      case PatchOp.Connect(route) =>
        val others = patch.routes.filterNot(r => r.source == route.source && r.target == route.target)
        Right(patch.copy(routes = others :+ route))
      case PatchOp.ClearRoutes => Right(patch.copy(routes = Nil))

  private def compile(
    patch: SynthPatch, editedEdges: Map[(String, String), Int]
  ): Either[List[SynthDiagnostic], CompiledDspGraph] =
    val audio = patch.routes.collect { case r: AudioRoute => r }
    def index(r: AudioRoute) = editedEdges.get((r.source, r.target))
    val selfErrors = audio.collect { case r if r.osc == r.port.osc => SelfFmRoutingError(index(r), r.osc) }
    // With exactly two oscillators, the only remaining cycle is the reciprocal A/B pair.
    val between = audio.filter(r => r.osc != r.port.osc)
    val sources = between.map(_.osc).toSet
    val cycleErrors = Option.when(sources == Set(OscSlot.A, OscSlot.B)) {
      ModulationCycleDetected(between.flatMap(index).maxOption, List("A", "B", "A"))
    }.toList
    val activeSlots = patch.lfos.map(_.slot)
    val duplicateSlots = Option.when(activeSlots.distinct.size != activeSlots.size) {
      InvalidField(None, "lfos", "unique LFO slots", activeSlots.map(_.number).asJson)
    }.toList
    val missingSources = patch.routes.collect {
      case r @ ControlRoute(source, _, _) if !sourceActive(patch, source) =>
        InvalidField(editedEdges.get((r.source, r.target)), "source", "active modulation source", r.source.asJson)
    }
    val invalidCurves = patch.lfos.zipWithIndex.collect { case (Lfo(_, _, LfoShape.Custom(points), _), position) =>
      LfoShape.validatePoints(points).left.toOption.map(reason =>
        InvalidField(None, s"lfos[$position].shape", reason, points.asJson))
    }.flatten
    val errors = selfErrors ++ cycleErrors ++ duplicateSlots ++ missingSources ++ invalidCurves
    if errors.nonEmpty then Left(errors)
    else
      val order = if sources.contains(OscSlot.B) then List(OscSlot.B, OscSlot.A) else List(OscSlot.A, OscSlot.B)
      val tables = List(patch.oscA.wavetable, patch.oscB.wavetable).distinct.map(Wavetable.resolve)
      Right(CompiledDspGraph(
        schemaVersion = 5, oscA = patch.oscA, oscB = patch.oscB, oscillatorOrder = order,
        wavetables = tables,
        lfos = patch.lfos,
        cutoffHz = patch.filter.cutoffHz, resonance = patch.filter.resonance, routes = patch.routes,
        amplitudeEnvelope = patch.ampEnvelope, modEnvelopes = patch.modEnvelopes, fmDepthRadiansAtFullScale = 2.0 * math.Pi,
        cutoffDepthOctavesAtFullScale = 4.0
      ))
