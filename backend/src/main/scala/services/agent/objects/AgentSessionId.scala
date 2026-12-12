package services.agent.objects

import io.circe.{Decoder, Encoder}
import java.util.UUID

opaque type AgentSessionId = UUID

object AgentSessionId:
  def apply(value: UUID): AgentSessionId = value
  extension (id: AgentSessionId) def value: UUID = id
  given Encoder[AgentSessionId] = Encoder.encodeUUID
  given Decoder[AgentSessionId] = Decoder.decodeUUID
