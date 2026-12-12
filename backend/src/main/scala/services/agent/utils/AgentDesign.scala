package services.agent.utils

import cats.effect.IO
import cats.syntax.all.*
import io.circe.Json
import services.agent.objects.{AgentAttempt, AttemptSource}
import services.agent.objects.apiTypes.AgentOutcome
import services.synth.objects.apiTypes.MutationResult
import services.system.HttpError

object AgentDesign:
  /** A repair always replaces the whole batch and runs against the original snapshot. */
  private[agent] def run(
    submitted: Option[Json],
    allowModel: Boolean,
    generate: Option[AgentAttempt] => IO[Either[String, Json]],
    evaluate: Json => IO[MutationResult],
    record: AgentAttempt => IO[Unit]
  ): IO[(List[AgentAttempt], AgentOutcome)] =
    def execute(raw: Json, source: AttemptSource): IO[(AgentAttempt, AgentOutcome)] =
      evaluate(raw).map {
        case MutationResult.Applied(revisionId, graph) =>
          AgentAttempt(source, raw, Nil) -> AgentOutcome.Applied(revisionId, graph)
        case MutationResult.Rejected(errors) =>
          AgentAttempt(source, raw, errors) -> AgentOutcome.Rejected(errors)
      }.recover {
        case _: HttpError.Conflict => AgentAttempt(source, raw, Nil) -> AgentOutcome.RevisionConflict
      }.flatTap { case (attempt, _) => record(attempt) }

    val first: IO[Either[String, (AttemptSource, Json)]] = submitted match
      case Some(raw) => IO.pure(Right(AttemptSource.Submitted -> raw))
      case None => generate(None).map(_.map(raw => AttemptSource.Model -> raw))

    first.flatMap {
      case Left(message) => IO.pure(Nil -> AgentOutcome.ProviderUnavailable(message))
      case Right((source, raw)) =>
        execute(raw, source).flatMap { case (attempt, outcome) =>
          outcome match
            case AgentOutcome.Rejected(_) if allowModel =>
              generate(Some(attempt)).flatMap {
                case Left(message) => IO.pure(List(attempt) -> AgentOutcome.ProviderUnavailable(message))
                case Right(replacement) =>
                  execute(replacement, AttemptSource.Model).map { case (repair, result) =>
                    List(attempt, repair) -> result
                  }
              }
            case _ => IO.pure(List(attempt) -> outcome)
        }
    }
