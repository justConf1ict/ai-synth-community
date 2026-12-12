import type { AuthResponse } from '@/objects/auth'
import { postMessage } from '../request'

export class RegisterUserAPI {
  constructor(readonly username: string, readonly password: string) {}

  send(): Promise<AuthResponse> {
    return postMessage('RegisterUserMessage', { username: this.username, password: this.password }, 'public')
  }
}
