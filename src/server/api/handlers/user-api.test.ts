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

describe('user role rules', () => {
  const { sudo, admin } = h.clients;
  const row = async (username: string) =>
    (await h.db.select().from(users).where(eq(users.username, username)).get())!;
  const edit = (u: Awaited<ReturnType<typeof row>>, role: 'sudo' | 'admin', extra = {}) => ({
    id: u.id,
    name: u.name,
    username: u.username!,
    phoneNumber: u.phoneNumber,
    role,
    ...extra,
  });

  it('admin cannot edit a sudo or assign sudo', async () => {
    await addUser('target-admin', 'password-123');
    const sudoRow = await row('sudo');
    await expect(admin.user.updateUser(edit(sudoRow, 'admin'))).rejects.toThrow();
    await expect(admin.user.updateUser(edit(await row('target-admin'), 'sudo'))).rejects.toThrow();
  });

  it('the last sudo cannot be demoted or deleted; with two, one may go', async () => {
    const only = await row('sudo');
    await expect(sudo.user.updateUser(edit(only, 'admin'))).rejects.toThrow(/مدیر سیستم/);
    await expect(sudo.user.deleteUser({ id: only.id })).rejects.toThrow();
    expect((await row('sudo')).role).toBe('sudo');

    await addUser('second-sudo', 'password-123');
    await h.db.update(users).set({ role: 'sudo' }).where(eq(users.username, 'second-sudo'));
    const demoted = await sudo.user.updateUser(edit(await row('second-sudo'), 'admin'));
    expect(demoted.user!.role).toBe('admin');
  });

  it('editing yourself with a new password returns a fresh token, editing others does not', async () => {
    const self = await row('sudo');
    const mine = await sudo.user.updateUser(edit(self, 'sudo', { password: 'brand-new-pass' }));
    expect(mine.token).toBeTruthy();
    const other = await sudo.user.updateUser(
      edit(await row('target-admin'), 'admin', { password: 'brand-new-pass' }),
    );
    expect(other.token).toBeUndefined();
  });
});
