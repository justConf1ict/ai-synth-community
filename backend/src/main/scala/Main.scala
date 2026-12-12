import cats.effect.{IO, IOApp, Resource}
import com.comcast.ip4s.{Port, host, port}
import org.http4s.ember.server.EmberServerBuilder
import services.agent.tables.AgentSessionsTable.AgentSessionsTableInitializer
import services.auth.tables.UserSessionsTable.UserSessionsTableInitializer
import services.auth.tables.UsersTable.UsersTableInitializer
import services.synth.tables.PatchRevisionsTable.PatchRevisionsTableInitializer
import services.synth.tables.SynthPatchesTable.SynthPatchesTableInitializer
import services.system.DatabaseSession
import services.system.routes.ApiRouter

object Main extends IOApp.Simple:
  private val httpPort = sys.env.get("HTTP_PORT").orElse(sys.env.get("PORT"))
    .fold(port"8080")(value => Port.fromInt(value.toInt).getOrElse(
      throw new IllegalArgumentException("Invalid HTTP port")
    ))

  override def run: IO[Unit] =
    val server = for
      _ <- DatabaseSession.initialize
      _ <- Resource.eval(DatabaseSession.withTransactionConnection { connection =>
        for
          _ <- UsersTableInitializer.initialize(connection)
          _ <- UserSessionsTableInitializer.initialize(connection)
          _ <- SynthPatchesTableInitializer.initialize(connection)
          _ <- PatchRevisionsTableInitializer.initialize(connection)
          _ <- AgentSessionsTableInitializer.initialize(connection)
        yield ()
      })
      server <- EmberServerBuilder.default[IO]
        .withHost(host"127.0.0.1").withPort(httpPort).withHttpApp(ApiRouter.httpApp).build
    yield server
    server.useForever
