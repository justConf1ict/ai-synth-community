package services.system.routes

import cats.effect.IO
import cats.syntax.semigroupk.*
import io.circe.syntax.*
import org.http4s.{HttpApp, HttpRoutes}
import org.http4s.circe.CirceEntityEncoder.*
import org.http4s.dsl.io.*
import org.http4s.implicits.*
import services.agent.routes.AgentRoutes
import services.auth.routes.AuthRoutes
import services.synth.routes.SynthRoutes
import services.system.api.APIMessageRouter
import services.system.objects.HealthResponse

object ApiRouter:
  private val health = HttpRoutes.of[IO] {
    case GET -> Root / "api" / "health" =>
      Ok(HealthResponse("ok", "synth-studio").asJson)
  }

  val httpApp: HttpApp[IO] = (health <+> APIMessageRouter.routes(
    AuthRoutes.apiMessages ++ SynthRoutes.apiMessages ++ AgentRoutes.apiMessages,
    AuthRoutes.resolveUserToken
  )).orNotFound
