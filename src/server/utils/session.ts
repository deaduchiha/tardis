import type { User } from '@/server/db/schema';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { join } from 'node:path';
import { eq, getTableColumns } from 'drizzle-orm';
import jwt from 'jsonwebtoken';
import { db } from '@/server/db';
import { users } from '@/server/db/schema';
import { getDataDir } from '@/server/utils/platform-dir';

const JWT_EXPIRES_IN = import.meta.env.VITE_JWT_EXPIRES_IN || '30d';

let cachedSecret: string | null = null;

/** Per-install signing key: generated on first run and kept in the app data folder, never in the bundle. */
function getJwtSecret(): string {
  if (cachedSecret) return cachedSecret;
  const file = join(getDataDir(), 'jwt-secret');
  try {
    cachedSecret = fs.readFileSync(file, 'utf8').trim();
  } catch {
    cachedSecret = '';
  }
  if (!cachedSecret) {
    cachedSecret = randomBytes(32).toString('base64');
    fs.writeFileSync(file, cachedSecret, { mode: 0o600 });
  }
  return cachedSecret;
}

interface UserPayload {
  id: number;
  /** Fingerprint of the password hash: changing the password ends old tokens. */
  pv: string;
}

const passwordVersion = (hash: string | null) =>
  createHash('sha256')
    .update(hash ?? '')
    .digest('hex')
    .slice(0, 16);

/**
 * Create a JWT token for a user
 */
export function createSession(user: { id: number; password: string | null }): string {
  const payload: UserPayload = { id: user.id, pv: passwordVersion(user.password) };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: JWT_EXPIRES_IN });
}

/**
 * Verify and decode a JWT token
 */
export async function getUserByToken(token: string): Promise<AuthUser | null> {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as Partial<UserPayload>;
    if (!decoded.id) return null;
    const user = await db
      .select(getTableColumns(users))
      .from(users)
      .where(eq(users.id, decoded.id))
      .get();
    if (!user || decoded.pv !== passwordVersion(user.password)) return null;
    const { password: _, ...authUser } = user;
    return authUser;
  } catch {
    return null;
  }
}

export type AuthUser = Omit<User, 'password'>;
