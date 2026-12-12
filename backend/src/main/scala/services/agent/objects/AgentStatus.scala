package services.agent.objects

import io.circe.{Decoder, Encoder}

enum AgentStatus(val wire: String):
  case Applied extends AgentStatus("applied")
  case Rejected extends AgentStatus("rejected")
  case ProviderUnavailable extends AgentStatus("providerUnavailable")
  case RevisionConflict extends AgentStatus("revisionConflict")

object AgentStatus:
  def fromString(value: String): Either[String, AgentStatus] =
    values.find(_.wire == value).toRight(s"Unknown agent status: $value")
  given Encoder[AgentStatus] = Encoder.encodeString.contramap(_.wire)
  given Decoder[AgentStatus] = Decoder.decodeString.emap(fromString)
