package services.synth.utils

import io.circe.Decoder

private[synth] object RefinedNumberDecoder:
  /** Check the decimal on the wire before conversion can round it onto a range boundary. */
  private[synth] def bounded[A](minimum: Double, maximum: Double)(from: Double => Either[String, A]): Decoder[A] =
    val lower = BigDecimal.decimal(minimum)
    val upper = BigDecimal.decimal(maximum)
    Decoder.decodeJson.emap { json =>
      json.asNumber.flatMap(_.toBigDecimal) match
        case Some(value) if value >= lower && value <= upper => from(value.toDouble)
        case _ => Left(s"expected a JSON number in $lower..$upper")
    }
