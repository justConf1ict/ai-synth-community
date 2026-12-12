package services.synth.objects.oscillator

import io.circe.generic.semiauto.deriveEncoder
import io.circe.Encoder

final case class Wavetable(id: WavetableSource, format: FrameFormat, frames: Vector[Vector[Double]])

object Wavetable:
  given Encoder.AsObject[Wavetable] = deriveEncoder

  def resolve(source: WavetableSource): Wavetable = source match
    case WavetableSource.Builtin(WavetableId.Basic) => Wavetable(source, FrameFormat.SineHarmonics, Vector(
      Vector(1.0, 0.0, 0.0, 0.0, 0.0, 0.0),
      Vector(0.47, 0.20, 0.13, 0.09, 0.06, 0.05)))
    case WavetableSource.Builtin(WavetableId.Reed) => Wavetable(source, FrameFormat.SineHarmonics, Vector(
      Vector(0.75, 0.0, 0.17, 0.0, 0.08, 0.0),
      Vector(0.36, 0.0, 0.42, 0.0, 0.22, 0.0)))
    case WavetableSource.Formula(formula) => Wavetable(source, FrameFormat.CycleSamples, formula.samples)

  val builtins = WavetableId.values.toList.map(id => resolve(WavetableSource.Builtin(id)))
