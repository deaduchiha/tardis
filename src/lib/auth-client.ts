const STORAGE_KEY = 'session_token'

function getBaseUrl() {
  const url = (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL
  if (url) return url
  return typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
}

function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem(STORAGE_KEY)
}

function setStoredToken(token: string): void {
  if (typeof window === 'undefined') return
  localStorage.setItem(STORAGE_KEY, token)
}

function clearStoredToken(): void {
  if (typeof window === 'undefined') return
  localStorage.removeItem(STORAGE_KEY)
}

export interface SessionUser {
  id: string
  name: string
  email: string
  username: string | null
}

export interface Session {
  user: SessionUser
  session: { userId: string }
}

export async function getSession(): Promise<{ data: Session | null }> {
  const token = getStoredToken()
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' }
  if (token) headers.Authorization = `Bearer ${token}`

  const res = await fetch(`${getBaseUrl()}/api/auth/session`, {
    credentials: 'include',
    headers,
  })
  const json = await res.json()
  return { data: json.data }
}

export async function login(username: string, password: string): Promise<{ user: SessionUser }> {
  const res = await fetch(`${getBaseUrl()}/api/auth/login`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err?.error ?? 'Login failed')
  }

  const json = await res.json()
  if (json.token) setStoredToken(json.token)
  return { user: json.user }
}

export async function deleteSession(): Promise<void> {
  clearStoredToken()
  await fetch(`${getBaseUrl()}/api/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  })
}
