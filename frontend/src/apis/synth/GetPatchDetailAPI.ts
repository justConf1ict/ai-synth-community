import type { PatchDetail } from '@/objects/synth'
import { postMessage } from '../request'

export class GetPatchDetailAPI {
  constructor(readonly patchId: string) {}

  send(): Promise<PatchDetail> {
    return postMessage('GetPatchDetailMessage', { patchId: this.patchId }, 'token')
  }
}
