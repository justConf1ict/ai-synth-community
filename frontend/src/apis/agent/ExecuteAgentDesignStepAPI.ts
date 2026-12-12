import type { AgentStepResponse } from '@/objects/agent'
import type { PatchOp } from '@/objects/synth'
import { postMessage } from '../request'

export class ExecuteAgentDesignStepAPI {
  constructor(readonly patchId: string, readonly input: { operations?: PatchOp[]; goal?: string }) {}

  send(): Promise<AgentStepResponse> {
    return postMessage('ExecuteAgentDesignStepMessage', { ...this.input, patchId: this.patchId }, 'token')
  }
}
