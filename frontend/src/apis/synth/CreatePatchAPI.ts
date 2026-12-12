import type { PatchDetail } from '@/objects/synth'
import { postMessage } from '../request'

export class CreatePatchAPI {
  constructor(readonly name: string) {}

  send(): Promise<PatchDetail> {
    return postMessage('CreatePatchMessage', { name: this.name }, 'token')
  }
}
