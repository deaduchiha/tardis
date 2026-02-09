import { eq } from 'drizzle-orm'
import { db } from '../db'
import { user } from '../schema'
import { getTokenFromHeaders, verifyToken } from './jwt'

export interface SessionUser {
  id: string
  name: string
  email: string
  username: string | null
}

export interface AuthSession {
  user: SessionUser
  session: { userId: string }
}

export async function getSession(headers: Headers): Promise<AuthSession | null> {
  const token = getTokenFromHeaders(headers)
  if (!token)
    return null

  const payload = verifyToken(token)
  if (!payload)
    return null

  const [foundUser] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username,
    })
    .from(user)
    .where(eq(user.id, payload.userId))
    .limit(1)

  if (!foundUser)
    return null

  return {
    user: foundUser,
    session: { userId: foundUser.id },
  }
}
