package services.agent

import cats.effect.unsafe.implicits.global
import com.sun.net.httpserver.HttpServer
import io.circe.Json
import java.net.InetSocketAddress
import java.nio.charset.StandardCharsets
import java.util.concurrent.atomic.AtomicInteger
import munit.FunSuite
import services.synth.objects.patch.SynthPatch
import services.agent.utils.ModelClient

final class ProviderFailureSuite extends FunSuite:
  private val key = "test-provider-key"

  private def failure(body: String, retryAfter: String): String =
    val server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0)
    val requests = AtomicInteger()
    server.createContext("/v1/chat/completions", exchange => {
      requests.incrementAndGet()
      try
        exchange.getRequestBody.readAllBytes()
        exchange.getResponseHeaders.set("Retry-After", retryAfter)
        exchange.getResponseHeaders.set("X-Debug", "private response header")
        val bytes = body.getBytes(StandardCharsets.UTF_8)
        exchange.sendResponseHeaders(429, bytes.length)
        exchange.getResponseBody.write(bytes)
      finally exchange.close()
    })
    server.start()
    try
      val result = ModelClient.post(s"http://127.0.0.1:${server.getAddress.getPort}/v1",
        "test-model", Some(key), "private user goal", SynthPatch.default, None).unsafeRunSync()
      assertEquals(requests.get(), 1)
      result.swap.toOption.getOrElse(fail("expected a provider failure"))
    finally server.stop(0)

  test("return only numeric provider code and retry seconds from a failing response"):
    val message = failure("""{"error":{"code":1302,"message":"private user goal"}}""", "30")
    assertEquals(message, "Model service returned HTTP 429 (code 1302). Retry after 30 seconds.")

  test("allow a short identifier and discard non-numeric Retry-After"):
    assertEquals(failure("""{"error":{"code":"rate_limit.request-2"}}""", "private response header"),
      "Model service returned HTTP 429 (code rate_limit.request-2).")

  test("suppress arbitrary bodies, oversized codes, and credentials in the code field"):
    val bodies = List("private response body",
      """{"error":{"code":"private user goal"}}""",
      Json.obj("error" -> Json.obj("code" -> Json.fromString("x" * 65))).noSpaces,
      Json.obj("error" -> Json.obj("code" -> Json.fromString(key))).noSpaces)
    bodies.foreach(body => assertEquals(failure(body, "-1"), "Model service returned HTTP 429."))
