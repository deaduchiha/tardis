import type { AuthUser } from '@/server/utils/session';
import { mock } from 'bun:test';
import { createRouterClient } from '@orpc/server';
import { banks, users } from '@/server/db/schema';
import { createTestDb } from './test-db';

/**
 * Shared harness for tests that call the REAL oRPC procedures against a migrated SQLite DB.
 * bun's mock.module is process-wide, so the DB/session mocks are installed exactly once and
 * every API test file shares them (tests must therefore create their own uniquely named data).
 */
export const TOKENS = {
  sudo: 'tok-sudo',
  admin: 'tok-admin',
  accountant: 'tok-accountant',
  technician: 'tok-technician',
} as const;

async function init() {
  const testDb = await createTestDb();
  const insertUser = async (role: 'sudo' | 'admin' | 'accountant' | 'technician', name: string) =>
    (
      await testDb.db
        .insert(users)
        .values({ name, phoneNumber: `09${role}`, role, username: role })
        .returning()
    )[0]!;
  const people = {
    sudo: await insertUser('sudo', 'مدیر'),
    admin: await insertUser('admin', 'ادمین'),
    accountant: await insertUser('accountant', 'حسابدار'),
    technician: await insertUser('technician', 'تکنسین'),
  };
  const bank = (
    await testDb.db.insert(banks).values({ name: 'ملی', balance: 500_000_000 }).returning()
  )[0]!;
  const byToken = new Map<string, unknown>(
    (Object.keys(TOKENS) as (keyof typeof TOKENS)[]).map((k) => [TOKENS[k], people[k]]),
  );

  mock.module('@/server/db', () => ({ db: testDb.db }));
  mock.module('@/server/utils/session', () => ({
    createSession: (u: { id: number }) => `session-${u.id}`,
    getUserByToken: async (token: string) => (byToken.get(token) as AuthUser | undefined) ?? null,
  }));
  process.on('exit', () => testDb.cleanup());

  // Handlers must be imported only after the mocks above are installed
  const [
    employees,
    payroll,
    invoices,
    repairRequests,
    purchases,
    banksApi,
    checks,
    products,
    customers,
    parts,
    user,
    workshopUsages,
  ] = await Promise.all([
    import('@/server/api/handlers/employees').then((m) => m.default),
    import('@/server/api/handlers/payroll').then((m) => m.default),
    import('@/server/api/handlers/invoices').then((m) => m.default),
    import('@/server/api/handlers/repair-requests').then((m) => m.default),
    import('@/server/api/handlers/purchases').then((m) => m.default),
    import('@/server/api/handlers/banks').then((m) => m.default),
    import('@/server/api/handlers/checks').then((m) => m.default),
    import('@/server/api/handlers/products').then((m) => m.default),
    import('@/server/api/handlers/customers').then((m) => m.default),
    import('@/server/api/handlers/parts').then((m) => m.default),
    import('@/server/api/handlers/user').then((m) => m.default),
    import('@/server/api/handlers/workshop-usages').then((m) => m.default),
  ]);
  const router = {
    employees,
    payroll,
    invoices,
    repairRequests,
    purchases,
    banks: banksApi,
    checks,
    products,
    customers,
    parts,
    user,
    workshopUsages,
  };
  const as = (role: keyof typeof TOKENS) =>
    createRouterClient(router, {
      context: { reqHeaders: new Headers({ Authorization: `Bearer ${TOKENS[role]}` }) },
    });

  return {
    testDb,
    db: testDb.db,
    bank,
    people,
    clients: {
      sudo: as('sudo'),
      admin: as('admin'),
      accountant: as('accountant'),
      technician: as('technician'),
    },
  };
}

let shared: ReturnType<typeof init> | null = null;
export function getApiHarness() {
  shared ??= init();
  return shared;
}
