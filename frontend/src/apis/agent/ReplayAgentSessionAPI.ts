import type { AgentReplayResponse } from '@/objects/agent'
import { postMessage } from '../request'

export class ReplayAgentSessionAPI {
  constructor(readonly sessionId: string) {}

  send(): Promise<AgentReplayResponse> {
    return postMessage('ReplayAgentSessionMessage', { sessionId: this.sessionId }, 'token')
  }
}
