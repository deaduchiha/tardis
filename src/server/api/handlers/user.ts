import type { Role } from '@/constants/permissions';
import { ORPCError } from '@orpc/server';
import { and, asc, count, eq, getTableColumns, ne, sql } from 'drizzle-orm';
import z from 'zod';
import { assignableRoles, ROLES } from '@/constants/permissions';
import { authMiddleware, requirePermission } from '@/server/api/middleware';
import { server } from '@/server/api/server';
import { db } from '@/server/db';
import { users } from '@/server/db/schema';
import { hashPassword, verifyPassword } from '@/server/utils/password';
import {
  clearFailures,
  lockedSeconds,
  recordFailure,
  throttleKey,
} from '@/server/utils/login-throttle';
import { deleteUnlessInUse } from '@/server/utils/fk-guard';
import { REMOTE_ADDRESS_HEADER } from '@/server/utils/remote-address';
import { createSession } from '@/server/utils/session';

/** The shop must always keep at least one owner, or restore, diagnostics and user admin become unreachable. */
async function assertAnotherSudoExists() {
  const sudoRow = await db
    .select({ value: count() })
    .from(users)
    .where(eq(users.role, 'sudo'))
    .get();
  if ((sudoRow?.value ?? 0) <= 1) {
    throw new ORPCError('BAD_REQUEST', { message: 'حداقل یک مدیر سیستم باید باقی بماند' });
  }
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOGIN_FAILED = 'Invalid username or password';

const login = server
  .input(
    z.object({
      username: z.string().min(1),
      password: z.string().min(8),
    }),
  )
  .handler(async ({ input, context }) => {
    const key = throttleKey(
      input.username,
      context.reqHeaders?.get(REMOTE_ADDRESS_HEADER) ?? undefined,
    );
    const wait = lockedSeconds(key);
    if (wait > 0) {
      throw new ORPCError('TOO_MANY_REQUESTS', {
        message: `تلاش‌های ناموفق زیاد بود. ${wait} ثانیه دیگر دوباره تلاش کنید`,
      });
    }

    const user = await db.select().from(users).where(eq(users.username, input.username)).get();
    const isPasswordValid = user?.password
      ? await verifyPassword(input.password, user.password)
      : false;

    if (!user || !isPasswordValid) {
      recordFailure(key);
      throw new ORPCError('BAD_REQUEST', { message: LOGIN_FAILED });
    }

    clearFailures(key);
    const token = createSession(user);

    const { password: _, ...userData } = user;

    return {
      success: true,
      token,
      user: userData,
    };
  });

/** True on a fresh install with no users yet: the login page then offers owner creation. */
const needsSetup = server.handler(async () => ({
  needsSetup: !(await db.select({ id: users.id }).from(users).limit(1).get()),
}));

/** Creates the first (sudo) user. Refused as soon as any user exists. */
const setupOwner = server
  .input(
    z.object({
      name: z.string().trim().min(1),
      username: z.string().trim().min(1),
      password: z.string().min(8),
      phoneNumber: z.string().trim().min(1),
    }),
  )
  .handler(async ({ input, context }) => {
    // Only the host PC itself may claim the owner account, never a LAN client
    const caller = context.reqHeaders?.get(REMOTE_ADDRESS_HEADER);
    if (!caller || !LOOPBACK.has(caller)) {
      throw new ORPCError('FORBIDDEN', {
        message: 'راه‌اندازی اولیه فقط روی سیستم میزبان ممکن است',
      });
    }
    const password = await hashPassword(input.password);
    // Single statement: insert only while the table is empty, so two racing calls cannot both win
    const created = await db.run(sql`
      INSERT INTO users (name, username, password, phoneNumber, role, createdAt, updatedAt)
      SELECT ${input.name}, ${input.username}, ${password}, ${input.phoneNumber}, 'sudo',
             ${Math.floor(Date.now() / 1000)}, ${Math.floor(Date.now() / 1000)}
      WHERE NOT EXISTS (SELECT 1 FROM users)
    `);
    if (created.rowsAffected === 0) {
      throw new ORPCError('FORBIDDEN', { message: 'راه‌اندازی اولیه قبلاً انجام شده است' });
    }
    const user = await db.select().from(users).where(eq(users.username, input.username)).get();
    const { password: _, ...userData } = user!;
    return { success: true, token: createSession(user!), user: userData };
  });

const me = authMiddleware.handler(async ({ context }) => {
  return {
    success: true,
    user: context.user,
  };
});

const { password: _passwordCol, ...userPublicColumns } = getTableColumns(users);

const listUsers = requirePermission('api:users:write').handler(async () => {
  const rows = await db.select(userPublicColumns).from(users).orderBy(asc(users.id)).all();

  return {
    success: true,
    data: rows,
  };
});

const createAccountant = requirePermission('api:users:write')
  .input(
    z.object({
      name: z.string().min(1),
      username: z.string().min(1),
      password: z.string().min(8),
      phoneNumber: z.string().min(1),
      role: z.enum(ROLES).default('accountant'),
    }),
  )
  .handler(async ({ input, context }) => {
    const actorRole = context.user?.role as Role | undefined;
    const allowed = assignableRoles(actorRole);
    const role = input.role ?? 'accountant';

    if (!allowed.includes(role)) {
      throw new ORPCError('FORBIDDEN', {
        message: 'شما مجاز به ایجاد کاربر با این نقش نیستید',
      });
    }

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, input.username.trim()))
      .get();

    if (existing) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'این نام کاربری قبلاً ثبت شده است',
      });
    }

    await db
      .insert(users)
      .values({
        name: input.name.trim(),
        username: input.username.trim(),
        password: await hashPassword(input.password),
        phoneNumber: input.phoneNumber.trim(),
        role,
      })
      .run();

    const created = await db
      .select(userPublicColumns)
      .from(users)
      .where(eq(users.username, input.username.trim()))
      .get();

    return {
      success: true,
      user: created,
    };
  });

const updateUser = requirePermission('api:users:write')
  .input(
    z.object({
      id: z.number().int().positive(),
      name: z.string().min(1),
      username: z.string().min(1),
      phoneNumber: z.string().min(1),
      role: z.enum(ROLES),
      password: z.string().min(8).optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const actorRole = context.user?.role as Role | undefined;
    const allowed = assignableRoles(actorRole);

    const existing = await db.select().from(users).where(eq(users.id, input.id)).get();

    if (!existing) {
      throw new ORPCError('NOT_FOUND', {
        message: 'کاربر یافت نشد',
      });
    }

    if (!allowed.includes(existing.role as Role)) {
      throw new ORPCError('FORBIDDEN', {
        message: 'شما مجاز به ویرایش این کاربر نیستید',
      });
    }

    if (!allowed.includes(input.role)) {
      throw new ORPCError('FORBIDDEN', {
        message: 'شما مجاز به اختصاص این نقش نیستید',
      });
    }

    if (existing.role === 'sudo' && input.role !== 'sudo') await assertAnotherSudoExists();

    const usernameTaken = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.username, input.username.trim()), ne(users.id, input.id)))
      .get();

    if (usernameTaken) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'این نام کاربری قبلاً ثبت شده است',
      });
    }

    const patch: {
      name: string;
      username: string;
      phoneNumber: string;
      role: Role;
      password?: string;
    } = {
      name: input.name.trim(),
      username: input.username.trim(),
      phoneNumber: input.phoneNumber.trim(),
      role: input.role,
    };

    if (input.password) patch.password = await hashPassword(input.password);

    await db.update(users).set(patch).where(eq(users.id, input.id)).run();

    const updated = await db
      .select(userPublicColumns)
      .from(users)
      .where(eq(users.id, input.id))
      .get();

    // A new password ends the old tokens, so an owner editing themself gets a fresh one
    const token =
      input.password && input.id === context.user?.id
        ? createSession({ id: input.id, password: patch.password! })
        : undefined;

    return {
      success: true,
      user: updated,
      token,
    };
  });

const deleteUser = requirePermission('api:users:write')
  .input(
    z.object({
      id: z.number().int().positive(),
    }),
  )
  .handler(async ({ input, context }) => {
    const actorId = context.user?.id;
    const actorRole = context.user?.role as Role | undefined;
    const allowed = assignableRoles(actorRole);

    if (actorId != null && input.id === actorId) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'نمی‌توانید حساب خودتان را حذف کنید',
      });
    }

    const existing = await db.select().from(users).where(eq(users.id, input.id)).get();

    if (!existing) {
      throw new ORPCError('NOT_FOUND', {
        message: 'کاربر یافت نشد',
      });
    }

    if (!allowed.includes(existing.role as Role)) {
      throw new ORPCError('FORBIDDEN', {
        message: 'شما مجاز به حذف این کاربر نیستید',
      });
    }

    if (existing.role === 'sudo') await assertAnotherSudoExists();

    await deleteUnlessInUse(
      () => db.delete(users).where(eq(users.id, input.id)).run(),
      'این کاربر فاکتور یا سند ثبت کرده و قابل حذف نیست',
    );

    return { success: true };
  });

const updatePassword = requirePermission('api:users:password')
  .input(
    z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8),
    }),
  )
  .handler(async ({ input, context }) => {
    const userId = context.user?.id;
    if (!userId) {
      throw new ORPCError('UNAUTHORIZED', {
        message: 'Authentication required',
      });
    }

    const user = await db.select().from(users).where(eq(users.id, userId)).get();

    if (!user?.password) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'کاربر یافت نشد',
      });
    }

    if (!(await verifyPassword(input.currentPassword, user.password))) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'رمز عبور فعلی نادرست است',
      });
    }

    const newHash = await hashPassword(input.newPassword);
    await db.update(users).set({ password: newHash }).where(eq(users.id, userId)).run();

    // Old tokens stop working with the old hash, so hand back a fresh one for this session
    return { success: true, token: createSession({ id: userId, password: newHash }) };
  });

export default {
  login,
  needsSetup,
  setupOwner,
  me,
  listUsers,
  createAccountant,
  updateUser,
  deleteUser,
  updatePassword,
};
