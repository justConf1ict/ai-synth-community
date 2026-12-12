package services.synth.objects.patch

import io.circe.{Decoder, DecodingFailure, Encoder, HCursor}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import io.circe.syntax.*
import services.synth.objects.lfo.{Lfo, LfoShape}
import services.synth.objects.modulation.{EnvelopeSlot, ModulationRoute}
import services.synth.objects.oscillator.{Oscillator, WavetableId, WavetableSource}
import services.synth.objects.parameters.{Bipolar, CutoffHz, LfoHz, Normalized, Semitones}

final case class SynthPatch(
  oscA: Oscillator,
  oscB: Oscillator,
  filter: Filter,
  ampEnvelope: Adsr,
  modEnvelopes: Map[EnvelopeSlot.Mod, Adsr],
  lfos: List[Lfo],
  routes: List[ModulationRoute]
)

object SynthPatch:
  given Encoder.AsObject[SynthPatch] = deriveEncoder
  private val decodeCurrent = deriveDecoder[SynthPatch]

  given Decoder[SynthPatch] = Decoder.instance { cursor =>
    val decoded =
      if cursor.downField("modEnvelopes").succeeded then decodeCurrent(cursor)
      else if cursor.downField("modEnvelope").succeeded then decodeFixedModEnvelope(cursor)
      else if !cursor.downField("filter").succeeded && cursor.downField("cutoffHz").succeeded then decodeLegacy(cursor)
      else decodeCurrent(cursor)
    decoded.flatMap { patch =>
      Either.cond(patch.lfos.map(_.slot).distinct.size == patch.lfos.size, patch,
        DecodingFailure("expected one LFO per slot", cursor.downField("lfos").history))
    }
  }

  /** Versions 2 and 3 always supplied ENV 2, even when it had no outgoing routes. */
  private def decodeFixedModEnvelope(cursor: HCursor): Decoder.Result[SynthPatch] =
    for
      env2 <- cursor.get[Adsr]("modEnvelope")
      lfos <- if cursor.downField("lfos").succeeded then cursor.get[List[Lfo]]("lfos")
        else
          val lfo = cursor.downField("lfo")
          for
            rate <- lfo.get[LfoHz]("rateHz")
            shape <- lfo.get[LfoShape]("shape")
          yield List(Lfo.default.copy(rateHz = rate, shape = shape))
      modEnvelopes = Map[EnvelopeSlot.Mod, Adsr](EnvelopeSlot.Mod.Two -> env2)
      patch <- decodeCurrent.tryDecode(cursor.withFocus(_.mapObject(_.add("modEnvelopes", modEnvelopes.asJson).add("lfos", lfos.asJson))))
    yield patch

  /** The first snapshot format stored the two filter/LFO controls at the top level. */
  private def decodeLegacy(cursor: HCursor): Decoder.Result[SynthPatch] =
    def oscillator(key: String): Decoder.Result[Oscillator] =
      val osc = cursor.downField(key)
      if osc.downField("pitch").succeeded then osc.as[Oscillator]
      else osc.withFocus(_.mapObject(_.add("pitch", Semitones.zero.asJson))).as[Oscillator]

    for
      oscA <- oscillator("oscA")
      oscB <- oscillator("oscB")
      cutoff <- cursor.get[CutoffHz]("cutoffHz")
      rate <- cursor.get[LfoHz]("lfoHz")
      amp <- if cursor.downField("amplitudeEnvelope").succeeded then cursor.get[Adsr]("amplitudeEnvelope")
        else Right(Adsr.default)
      routes <- cursor.get[List[ModulationRoute]]("routes")
    yield SynthPatch(oscA, oscB, Filter(cutoff, Normalized.zero), amp,
      Map(EnvelopeSlot.Mod.Two -> Adsr.default), List(Lfo.default.copy(rateHz = rate)), routes)

  val default = SynthPatch(
    Oscillator(WavetableSource.Builtin(WavetableId.Basic), Normalized.zero, Normalized.half, Bipolar.zero),
    Oscillator(WavetableSource.Builtin(WavetableId.Reed), Normalized.zero, Normalized.zero, Bipolar.zero),
    Filter.default, Adsr.default, Map.empty, List(Lfo.default), Nil
  )
