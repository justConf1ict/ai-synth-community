import type { AuthResponse } from '@/objects/auth'

const storageKey = 'synth-studio.session'

export function getSession(): AuthResponse | null {
  try {
    const stored = localStorage.getItem(storageKey)
    if (!stored) return null
    const value = JSON.parse(stored)
    if (typeof value?.userId === 'string' && typeof value.username === 'string' &&
        typeof value.userToken === 'string' && value.userToken.length > 0) return value
  } catch { /* An expired client storage format should show the login screen. */ }
  return null
}

export function setSession(session: AuthResponse) {
  localStorage.setItem(storageKey, JSON.stringify(session))
}

export function clearSession() { localStorage.removeItem(storageKey) }
