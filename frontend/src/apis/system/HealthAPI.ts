import type { HealthResponse } from '@/objects/system'
import { request } from '../request'

export class HealthAPI {
  send(): Promise<HealthResponse> { return request('/api/health') }
}
