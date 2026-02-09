import process from 'node:process'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { db } from '../db'
import { account, user } from '../schema'
import {
  getTokenFromHeaders,
  SESSION_COOKIE,
  signToken,
  TOKEN_EXPIRY,
  verifyToken,
} from './jwt'
import { verifyPassword } from './password'

export const authRoutes = new Hono()

authRoutes.post('/api/auth/login', async (c) => {
  try {
    const body = await c.req.json<{ username: string, password: string }>()
    const { username, password } = body

    if (!username || !password) {
      return c.json({ error: 'Username and password required' }, 400)
    }

    const [foundUser] = await db
      .select()
      .from(user)
      .where(eq(user.username, username))
      .limit(1)

    if (!foundUser) {
      return c.json({ error: 'Invalid username or password' }, 401)
    }

    const [userAccount] = await db
      .select()
      .from(account)
      .where(eq(account.userId, foundUser.id))
      .limit(1)

    if (!userAccount?.password) {
      return c.json({ error: 'Invalid username or password' }, 401)
    }

    const valid = await verifyPassword(password, userAccount.password)
    if (!valid) {
      return c.json({ error: 'Invalid username or password' }, 401)
    }

    const token = signToken({ userId: foundUser.id })

    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Lax',
      path: '/',
      maxAge: TOKEN_EXPIRY,
    })

    return c.json({
      user: {
        id: foundUser.id,
        name: foundUser.name,
        email: foundUser.email,
        username: foundUser.username,
      },
      token,
    })
  }
  catch (err) {
    console.error('Login error:', err)
    return c.json({ error: 'Login failed' }, 500)
  }
})

authRoutes.post('/api/auth/logout', async (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  return c.json({ success: true })
})

authRoutes.get('/api/auth/session', async (c) => {
  const token = getCookie(c, SESSION_COOKIE) ?? getTokenFromHeaders(c.req.raw.headers)
  if (!token) {
    return c.json({ data: null }, 200)
  }

  const payload = verifyToken(token)
  if (!payload) {
    deleteCookie(c, SESSION_COOKIE, { path: '/' })
    return c.json({ data: null }, 200)
  }

  const [foundUser] = await db
    .select()
    .from(user)
    .where(eq(user.id, payload.userId))
    .limit(1)

  if (!foundUser) {
    deleteCookie(c, SESSION_COOKIE, { path: '/' })
    return c.json({ data: null }, 200)
  }

  return c.json({
    data: {
      user: {
        id: foundUser.id,
        name: foundUser.name,
        email: foundUser.email,
        username: foundUser.username,
      },
      session: {
        userId: foundUser.id,
        expiresAt: new Date(payload.exp * 1000),
      },
    },
  })
})
