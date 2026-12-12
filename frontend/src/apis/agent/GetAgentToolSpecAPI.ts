import type { AgentToolSpec } from '@/objects/agent'
import { postMessage } from '../request'

export class GetAgentToolSpecAPI {
  send(): Promise<AgentToolSpec> {
    return postMessage('GetAgentToolSpecMessage', {}, 'public')
  }
}
