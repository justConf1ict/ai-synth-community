import type { AuthResponse } from '@/objects/auth'
import { postMessage } from '../request'

export class LoginAPI {
  constructor(readonly username: string, readonly password: string) {}

  send(): Promise<AuthResponse> {
    return postMessage('LoginMessage', { username: this.username, password: this.password }, 'public')
  }
}
