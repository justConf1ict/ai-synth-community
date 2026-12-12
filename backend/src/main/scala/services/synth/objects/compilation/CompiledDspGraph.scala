package services.synth.objects.compilation

import io.circe.{Decoder, Encoder}
import io.circe.generic.semiauto.{deriveDecoder, deriveEncoder}
import services.synth.objects.modulation.{EnvelopeSlot, ModulationRoute}
import services.synth.objects.oscillator.{OscSlot, Oscillator, Wavetable}
import services.synth.objects.parameters.{CutoffHz, Normalized}
import services.synth.objects.patch.Adsr
import services.synth.objects.lfo.Lfo
import services.synth.utils.SynthCompiler

/** The renderer reads oscillator taps before level and pan, in oscillatorOrder. */
final case class CompiledDspGraph private[synth] (
  schemaVersion: Int,
  oscA: Oscillator,
  oscB: Oscillator,
  oscillatorOrder: List[OscSlot],
  wavetables: List[Wavetable],
  lfos: List[Lfo],
  cutoffHz: CutoffHz,
  resonance: Normalized,
  routes: List[ModulationRoute],
  amplitudeEnvelope: Adsr,
  modEnvelopes: Map[EnvelopeSlot.Mod, Adsr],
  fmDepthRadiansAtFullScale: Double,
  cutoffDepthOctavesAtFullScale: Double
)

object CompiledDspGraph:
  given Encoder.AsObject[CompiledDspGraph] = deriveEncoder
  given Decoder[CompiledDspGraph] = deriveDecoder[CompiledDspGraph].emap(SynthCompiler.checkDecodedGraph)
