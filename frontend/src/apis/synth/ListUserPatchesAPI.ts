import type { PatchSummary } from '@/objects/synth'
import { postMessage } from '../request'

export class ListUserPatchesAPI {
  send(): Promise<PatchSummary[]> {
    return postMessage('ListUserPatchesMessage', {}, 'token')
  }
}
