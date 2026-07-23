import type { Role } from '@/constants/permissions'
import { ORPCError } from '@orpc/server'
import { asc, eq, getTableColumns } from 'drizzle-orm'
import z from 'zod'
import { assignableRoles, ROLES } from '@/constants/permissions'
import { authMiddleware, requirePermission } from '@/server/api/middleware'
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

const { password: _passwordCol, ...userPublicColumns } = getTableColumns(users)

const listUsers = requirePermission('api:users:write')
  .handler(async () => {
    const rows = await db
      .select(userPublicColumns)
      .from(users)
      .orderBy(asc(users.id))
      .all()

    return {
      success: true,
      data: rows,
    }
  })

const createAccountant = requirePermission('api:users:write')
  .input(z.object({
    name: z.string().min(1),
    username: z.string().min(1),
    password: z.string().min(8),
    phoneNumber: z.string().min(1),
    role: z.enum(ROLES).default('accountant'),
  }))
  .handler(async ({ input, context }) => {
    const actorRole = context.user?.role as Role | undefined
    const allowed = assignableRoles(actorRole)
    const role = input.role ?? 'accountant'

    if (!allowed.includes(role)) {
      throw new ORPCError('FORBIDDEN', {
        message: 'شما مجاز به ایجاد کاربر با این نقش نیستید',
      })
    }

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, input.username.trim()))
      .get()

    if (existing) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'این نام کاربری قبلاً ثبت شده است',
      })
    }

    await db.insert(users).values({
      name: input.name.trim(),
      username: input.username.trim(),
      password: input.password,
      phoneNumber: input.phoneNumber.trim(),
      role,
    }).run()

    const created = await db
      .select(userPublicColumns)
      .from(users)
      .where(eq(users.username, input.username.trim()))
      .get()

    return {
      success: true,
      user: created,
    }
  })

const updatePassword = requirePermission('api:users:password')
  .input(z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8),
  }))
  .handler(async ({ input, context }) => {
    const userId = context.user?.id
    if (!userId) {
      throw new ORPCError('UNAUTHORIZED', {
        message: 'Authentication required',
      })
    }

    const user = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .get()

    if (!user?.password) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'کاربر یافت نشد',
      })
    }

    if (!verifyPassword(input.currentPassword, user.password)) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'رمز عبور فعلی نادرست است',
      })
    }

    await db
      .update(users)
      .set({ password: input.newPassword })
      .where(eq(users.id, userId))
      .run()

    return { success: true }
  })

export default {
  login,
  me,
  listUsers,
  createAccountant,
  updatePassword,
}
