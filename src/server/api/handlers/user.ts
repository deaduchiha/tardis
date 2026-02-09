import { ORPCError } from '@orpc/server'
import { eq } from 'drizzle-orm'
import z from 'zod'
import { authMiddleware } from '@/server/api/middleware'
import { server } from '@/server/api/server'
import { db } from '@/server/db'
import { users } from '@/server/db/schema'
import { verifyPassword } from '@/server/utils/password'
import { createSession } from '@/server/utils/session'

const login = server
  .input(z.object({
    username: z.string().min(1),
    password: z.string().min(8),
  }))
  .handler(async ({ input }) => {
    const user = await db
      .select()
      .from(users)
      .where(eq(users.username, input.username))
      .get()

    if (!user || !user.password) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'Invalid phone number or password',
      })
    }

    const isPasswordValid = verifyPassword(input.password, user.password)

    if (!isPasswordValid) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'Invalid username or password',
      })
    }

    // Create session and get token
    const token = await createSession(user)

    const { password: _, ...userData } = user

    return {
      success: true,
      token,
      user: userData,
    }
  })

const me = authMiddleware
  .handler(async ({ context }) => {
    return {
      success: true,
      user: context.user,
    }
  })

export default {
  login,
  me,
}
