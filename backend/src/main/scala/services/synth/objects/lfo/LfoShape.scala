package services.synth.objects.lfo

import io.circe.{Decoder, DecodingFailure, Encoder, Json}
import io.circe.syntax.*

enum LfoShape(val wire: String):
  case Sine extends LfoShape("sine")
  case Triangle extends LfoShape("triangle")
  case Square extends LfoShape("square")
  case Saw extends LfoShape("saw")
  case Custom(points: List[CurvePoint]) extends LfoShape("custom")

object LfoShape:
  val builtins: List[LfoShape] = List(Sine, Triangle, Square, Saw)
  val maxPoints = 32
  def fromString(value: String): Either[String, LfoShape] =
    builtins.find(_.wire == value).toRight(s"expected ${builtins.map(_.wire).mkString(" | ")}")

  private def checkPoints[E](points: List[CurvePoint])(error: (String, Option[Int]) => E): Either[E, List[CurvePoint]] =
    if points.length < 2 || points.length > maxPoints then Left(error(s"expected 2..$maxPoints points", None))
    else if points.head.x.value != 0 then Left(error("expected first x=0", Some(0)))
    else if points.last.x.value != 1 then Left(error("expected last x=1", Some(points.length - 1)))
    else
      val unordered = points.zip(points.tail).indexWhere((a, b) => a.x.value >= b.x.value)
      if unordered >= 0 then Left(error("expected strictly increasing x positions", Some(unordered + 1)))
      else Right(points)

  def validatePoints(points: List[CurvePoint]): Either[String, List[CurvePoint]] =
    checkPoints(points)((message, _) => message)

  given Encoder[LfoShape] = Encoder.instance {
    case Custom(points) => Json.obj("points" -> points.asJson)
    case shape => Json.fromString(shape.wire)
  }
  given Decoder[LfoShape] = Decoder.instance { cursor =>
    if cursor.value.isString then Decoder.decodeString.emap(fromString).apply(cursor)
    else
      val points = cursor.downField("points")
      points.as[List[CurvePoint]].flatMap { decoded =>
        checkPoints(decoded) { (message, index) =>
          val field = index.fold(points)(i => points.downN(i).downField("x"))
          DecodingFailure(message, field.history)
        }.map(Custom(_))
      }
  }
