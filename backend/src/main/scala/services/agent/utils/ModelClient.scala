package services.agent.utils

import cats.effect.IO
import io.circe.Json
import io.circe.parser.parse
import io.circe.syntax.*
import java.net.URI
import java.net.http.{HttpClient, HttpRequest, HttpResponse}
import java.nio.charset.StandardCharsets
import java.time.Duration
import scala.jdk.OptionConverters.*
import services.synth.objects.patch.{PatchOp, SynthPatch}
import services.agent.objects.AgentAttempt
import scala.util.control.NonFatal

object ModelClient:
  private lazy val client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(7)).build()

  private[agent] def generate(
    goal: String, basePatch: SynthPatch, previous: Option[AgentAttempt]
  ): IO[Either[String, Json]] =
    (sys.env.get("SYNTH_LLM_BASE_URL").filter(_.nonEmpty), sys.env.get("SYNTH_LLM_MODEL").filter(_.nonEmpty)) match
      case (Some(baseUrl), Some(model)) =>
        post(baseUrl, model, sys.env.get("SYNTH_LLM_API_KEY"), goal, basePatch, previous)
      case _ => IO.pure(Left("Set SYNTH_LLM_BASE_URL and SYNTH_LLM_MODEL to use live generation."))

  private[agent] def post(baseUrl: String, model: String, key: Option[String], goal: String,
                          basePatch: SynthPatch, previous: Option[AgentAttempt]): IO[Either[String, Json]] =
    val instruction =
      """Return one JSON object with an "operations" array using only the provided synth tool spec.
        |The patch is the unchanged starting point. Produce a complete replacement batch for the user's goal.
        |If previousAttempt is supplied, correct its diagnostics. No markdown or commentary.""".stripMargin
    val task = Json.obj(
      "goal" -> goal.asJson, "toolSpec" -> PatchOp.toolSpec,
      "patch" -> basePatch.asJson, "previousAttempt" -> previous.asJson
    )
    val payload = Json.obj("model" -> model.asJson, "messages" -> Json.arr(
      Json.obj("role" -> "system".asJson, "content" -> instruction.asJson),
      Json.obj("role" -> "user".asJson, "content" -> task.noSpaces.asJson)
    ))
    IO.interruptibleMany {
      val endpoint = URI.create(baseUrl.stripSuffix("/") + "/chat/completions")
      val builder = HttpRequest.newBuilder(endpoint)
        .timeout(Duration.ofSeconds(40))
        .header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(payload.noSpaces, StandardCharsets.UTF_8))
      key.filter(_.nonEmpty).foreach(value => builder.header("Authorization", "Bearer " + value))
      val response = client.send(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8))
      if response.statusCode() / 100 != 2 then Left(providerFailure(response, key))
      else parse(response.body()).flatMap(_.hcursor.downField("choices").downArray.downField("message").get[String]("content"))
        .left.map(_ => "Model service returned an unreadable chat completion.")
        .map(extractOperations)
    }.handleError {
      case NonFatal(_) => Left("Could not connect to the configured model service or the request timed out.")
    }

  private def providerFailure(response: HttpResponse[String], key: Option[String]): String =
    val code = parse(response.body()).toOption.flatMap(_.hcursor.downField("error").downField("code").focus)
      .flatMap(value => value.asString.orElse(value.asNumber.map(_.toString).filter(_.matches("-?[0-9]+"))))
      .filter(_.matches("[A-Za-z0-9_.-]{1,64}"))
      .filterNot(value => key.exists(secret => secret.nonEmpty && value.contains(secret)))
    val retry = response.headers().firstValue("Retry-After").toScala
      .filter(_.matches("[0-9]{1,18}")).flatMap(_.toLongOption)
    s"Model service returned HTTP ${response.statusCode()}${code.fold("")(value => s" (code $value)")}." +
      retry.fold("")(seconds => s" Retry after $seconds seconds.")

  // Preserve malformed model text too: the normal operation decoder will produce a replayable diagnostic.
  private[agent] def extractOperations(content: String): Json =
    parse(content) match
      case Left(_) => Json.fromString(content)
      case Right(value) => value.hcursor.downField("operations").focus.getOrElse(value)
