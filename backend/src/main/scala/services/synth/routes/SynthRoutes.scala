package services.synth.routes

import io.circe.generic.auto.*
import services.synth.objects.oscillator.Wavetable
import services.synth.api.*
import services.synth.objects.apiTypes.{PatchDetail, PatchSummary}
import services.system.api.RegisteredAPIMessage
import services.system.api.RegisteredAPIMessage.{apiWithToken, noRequest}

object SynthRoutes:
  val apiMessages: List[RegisteredAPIMessage] = List(
    noRequest[ListWavetablesMessage, List[Wavetable]](ListWavetablesMessage()),
    apiWithToken[ListUserPatchesMessage, List[PatchSummary]],
    apiWithToken[CreatePatchMessage, PatchDetail],
    apiWithToken[GetPatchDetailMessage, PatchDetail]
  )
