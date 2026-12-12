package services.synth.api

import cats.effect.IO
import java.sql.Connection
import services.synth.objects.oscillator.Wavetable
import services.system.api.NoRequestMessage

final case class ListWavetablesMessage() extends NoRequestMessage[List[Wavetable]]:
  def plan(connection: Connection): IO[List[Wavetable]] = IO.pure(Wavetable.builtins)
