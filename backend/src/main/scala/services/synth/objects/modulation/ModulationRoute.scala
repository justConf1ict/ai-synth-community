package services.synth.objects.modulation

import io.circe.{Decoder, DecodingFailure, Encoder, Json}
import io.circe.syntax.*
import services.synth.objects.oscillator.OscSlot
import services.synth.objects.parameters.Bipolar

enum ModulationRoute(val source: String, val target: String, val depth: Bipolar):
  case AudioRoute(osc: OscSlot, port: ModTarget.PhaseFm, amount: Bipolar)
    extends ModulationRoute("osc" + osc.wire, port.wire, amount)
  case ControlRoute(control: ControlSource, port: ModTarget, amount: Bipolar)
    extends ModulationRoute(control.wire, port.wire, amount)

object ModulationRoute:
  given Encoder[ModulationRoute] = Encoder.instance { route =>
    Json.obj("source" -> route.source.asJson, "target" -> route.target.asJson, "depth" -> route.depth.asJson)
  }

  given Decoder[ModulationRoute] = Decoder.instance { cursor =>
    for
      source <- cursor.get[String]("source")
      target <- cursor.get[ModTarget]("target")
      depth <- cursor.get[Bipolar]("depth")
      route <- OscSlot.values.find(osc => source == "osc" + osc.wire) match
        case Some(osc) => target match
          case phase: ModTarget.PhaseFm => Right(AudioRoute(osc, phase, depth))
          case _ => Left(DecodingFailure("an oscillator source requires a phase FM target", cursor.downField("target").history))
        case None =>
          ControlSource.fromString(source)
            .left.map(_ => DecodingFailure("unknown modulation source", cursor.downField("source").history))
            .map(ControlRoute(_, target, depth))
    yield route
  }
