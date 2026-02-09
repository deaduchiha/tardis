function getBaseUrl() {
  const url = (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL
  if (url) return url
  return typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'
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
  const res = await fetch(`${getBaseUrl()}/api/auth/session`, {
    credentials: 'include',
    headers: { 'Cache-Control': 'no-store' },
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
  return { user: json.user }
}

export async function deleteSession(): Promise<void> {
  await fetch(`${getBaseUrl()}/api/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  })
}
