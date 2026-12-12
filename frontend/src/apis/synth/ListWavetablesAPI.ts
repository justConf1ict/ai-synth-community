import type { Wavetable } from '@/objects/synth'
import { postMessage } from '../request'

export class ListWavetablesAPI {
  send(): Promise<Wavetable[]> {
    return postMessage('ListWavetablesMessage', {}, 'public')
  }
}
