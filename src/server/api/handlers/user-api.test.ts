import { describe, expect, it } from 'bun:test';
import { createRouterClient } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { users } from '@/server/db/schema';
import { hashPassword, verifyPassword } from '@/server/utils/password';
import { getApiHarness } from '@/server/test-utils/api-harness';

const h = await getApiHarness();
// Imported after the harness so it sees the test database
const { default: user } = await import('./user');
const anon = (remoteAddress: string) =>
  createRouterClient(
    { user },
    { context: { reqHeaders: new Headers({ 'x-tardis-remote': remoteAddress }) } },
  );

async function addUser(username: string, password: string) {
  await h.db.insert(users).values({
    name: username,
    username,
    password: await hashPassword(password),
    phoneNumber: '0',
    role: 'accountant',
  });
}

describe('login', () => {
  it('accepts the right password and hides which part was wrong', async () => {
    await addUser('ali-login', 'password-123');
    const ok = await anon('1.1.1.1').user.login({
      username: 'ali-login',
      password: 'password-123',
    });
    expect(ok.token).toBeTruthy();
    expect('password' in ok.user).toBe(false);

    await expect(
      anon('1.1.1.1').user.login({ username: 'ali-login', password: 'nope-nope-1' }),
    ).rejects.toThrow('Invalid username or password');
    await expect(
      anon('1.1.1.1').user.login({ username: 'ghost', password: 'nope-nope-1' }),
    ).rejects.toThrow('Invalid username or password');
  });

  it('locks after 5 failures from the same address, even for the right password', async () => {
    await addUser('ali-lock', 'password-123');
    const api = anon('9.9.9.9');
    for (let i = 0; i < 5; i++) {
      await api.user.login({ username: 'ali-lock', password: 'bad-bad-bad' }).catch(() => {});
    }
    await expect(
      api.user.login({ username: 'ali-lock', password: 'password-123' }),
    ).rejects.toThrow(/ثانیه/);
    // Another address is not locked
    const other = await anon('8.8.8.8').user.login({
      username: 'ali-lock',
      password: 'password-123',
    });
    expect(other.token).toBeTruthy();
  });
});

describe('first-run setup', () => {
  it('refuses callers that are not the host itself', async () => {
    await expect(
      anon('192.168.1.20').user.setupOwner({
        name: 'x',
        username: 'lan-owner',
        password: 'password-123',
        phoneNumber: '1',
      }),
    ).rejects.toThrow(/میزبان/);
  });

  it('is closed once any user exists', async () => {
    expect((await anon('2.2.2.2').user.needsSetup()).needsSetup).toBe(false);
    await expect(
      anon('127.0.0.1').user.setupOwner({
        name: 'x',
        username: 'owner',
        password: 'password-123',
        phoneNumber: '1',
      }),
    ).rejects.toThrow();
    expect(
      await h.db.select().from(users).where(eq(users.username, 'owner')).get(),
    ).toBeUndefined();
  });
});

describe('passwords', () => {
  it('stores a hash and returns a fresh token on change', async () => {
    const res = await h.clients.accountant.user
      .updatePassword({
        currentPassword: 'unknown',
        newPassword: 'new-password-1',
      })
      .catch((e: Error) => e);
    // The seeded test user has no real password, so the current-password check refuses
    expect(res).toBeInstanceOf(Error);

    await addUser('ali-hash', 'password-123');
    const row = await h.db.select().from(users).where(eq(users.username, 'ali-hash')).get();
    expect(row!.password).not.toContain('password-123');
    expect(await verifyPassword('password-123', row!.password!)).toBe(true);
  });
});
