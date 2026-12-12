import type { AgentSessionSummary } from '@/objects/agent'
import { postMessage } from '../request'

export class ListAgentSessionsAPI {
  constructor(readonly patchId: string) {}

  send(): Promise<AgentSessionSummary[]> {
    return postMessage('ListAgentSessionsMessage', { patchId: this.patchId }, 'token')
  }
}
