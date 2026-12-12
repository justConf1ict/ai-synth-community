package services.agent.routes

import io.circe.Json
import services.agent.api.*
import services.agent.objects.apiTypes.{AgentReplayResponse, AgentSessionSummary, AgentStepResponse}
import services.system.api.RegisteredAPIMessage
import services.system.api.RegisteredAPIMessage.{apiWithToken, noRequest}

object AgentRoutes:
  val apiMessages: List[RegisteredAPIMessage] = List(
    noRequest[GetAgentToolSpecMessage, Json](GetAgentToolSpecMessage()),
    apiWithToken[ExecuteAgentDesignStepMessage, AgentStepResponse],
    apiWithToken[ReplayAgentSessionMessage, AgentReplayResponse],
    apiWithToken[ListAgentSessionsMessage, List[AgentSessionSummary]]
  )
