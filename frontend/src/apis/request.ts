import type { ErrorResponse } from '@/objects/system'
import { getSession } from './session'

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

export async function request<Response>(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(path, init)
  if (!response.ok) {
    const error: Partial<ErrorResponse> | null = await response.json().catch(() => null)
    throw new ApiError(response.status, error?.message ?? `Request failed (HTTP ${response.status}).`)
  }
  return response.json()
}

// Keep the Scala message name explicit: minification can change JavaScript class names.
export function postMessage<Response>(message: `${string}Message`, fields: object, access: 'public' | 'token'): Promise<Response> {
  const route = message.slice(0, -'Message'.length).toLowerCase()
  const body = access === 'token' ? { ...fields, userToken: getSession()?.userToken ?? '' } : fields
  return request<Response>(`/api/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}
