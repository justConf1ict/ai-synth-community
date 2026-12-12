package services.agent.api

import cats.effect.IO
import io.circe.Json
import java.sql.Connection
import services.synth.objects.patch.PatchOp
import services.system.api.NoRequestMessage

final case class GetAgentToolSpecMessage() extends NoRequestMessage[Json]:
  def plan(connection: Connection): IO[Json] = IO.pure(PatchOp.toolSpec)
