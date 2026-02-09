import { ORPCError, os } from '@orpc/server'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getTokenFromHeaders, signToken, verifyToken } from '../auth/jwt'
import { verifyPassword } from '../auth/password'
import { db } from '../db'
import { account, user } from '../schema'

const sessionUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  username: z.string().nullable(),
})

const loginInput = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
})

const loginOutput = z.object({
  user: sessionUserSchema,
  token: z.string(),
})

export const login = os
  .input(loginInput)
  .output(loginOutput)
  .handler(async ({ input }) => {
    const [foundUser] = await db
      .select()
      .from(user)
      .where(eq(user.username, input.username))
      .limit(1)

    if (!foundUser) {
      throw new ORPCError('UNAUTHORIZED', { message: 'Invalid username or password' })
    }

    const [userAccount] = await db
      .select()
      .from(account)
      .where(eq(account.userId, foundUser.id))
      .limit(1)

    if (!userAccount?.password) {
      throw new ORPCError('UNAUTHORIZED', { message: 'Invalid username or password' })
    }

    const valid = await verifyPassword(input.password, userAccount.password)
    if (!valid) {
      throw new ORPCError('UNAUTHORIZED', { message: 'Invalid username or password' })
    }

    const token = signToken({ userId: foundUser.id })

    return {
      user: {
        id: foundUser.id,
        name: foundUser.name,
        email: foundUser.email,
        username: foundUser.username,
      },
      token,
    }
  })

export const logout = os
  .input(z.void())
  .output(z.object({ success: z.boolean() }))
  .handler(async () => ({ success: true }))

const sessionOutput = z.object({
  data: z
    .object({
      user: sessionUserSchema,
      session: z.object({ userId: z.string() }),
    })
    .nullable(),
})

export const session = os
  .$context<{ headers: Headers }>()
  .input(z.void())
  .output(sessionOutput)
  .handler(async ({ context }) => {
    const token = getTokenFromHeaders(context.headers)
    if (!token) {
      return { data: null }
    }

    const payload = verifyToken(token)
    if (!payload) {
      return { data: null }
    }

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

    if (!foundUser) {
      return { data: null }
    }

    return {
      data: {
        user: foundUser,
        session: { userId: foundUser.id },
      },
    }
  })

export const authRouter = {
  login,
  logout,
  session,
}
