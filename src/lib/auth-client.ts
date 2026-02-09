import { apiClient } from '@/server/client'

const STORAGE_KEY = 'session_token'

function setStoredToken(token: string): void {
  if (typeof window === 'undefined')
    return
  localStorage.setItem(STORAGE_KEY, token)
}

function clearStoredToken(): void {
  if (typeof window === 'undefined')
    return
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
  const result = await apiClient.auth.session()
  return { data: result.data }
}

export async function login(username: string, password: string): Promise<{ user: SessionUser }> {
  try {
    const result = await apiClient.auth.login({ username, password })
    if (result.token)
      setStoredToken(result.token)
    return { user: result.user }
  }
  catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Login failed'
    throw new Error(message)
  }
}

export async function deleteSession(): Promise<void> {
  clearStoredToken()
  await apiClient.auth.logout()
}
