import type { User } from '@/server/db/schema';
import { and, eq, getTableColumns } from 'drizzle-orm';
import jwt from 'jsonwebtoken';
import { db } from '@/server/db';
import { users } from '@/server/db/schema';

// Use a secret key - in production, load from env or generate on first run

const JWT_SECRET = import.meta.env.VITE_JWT_SECRET;
if (!JWT_SECRET)
  throw new Error(
    'VITE_JWT_SECRET is not defined. Please set VITE_JWT_SECRET in your environment variables.',
  );

const JWT_EXPIRES_IN = import.meta.env.VITE_JWT_EXPIRES_IN || '30d';

interface UserPayload {
  id: number;
}

/**
 * Create a JWT token for a user
 */
export function createSession(user: UserPayload): string {
  return jwt.sign(
    {
      id: user.id,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN },
  );
}

/**
 * Verify and decode a JWT token
 */
export async function getUserByToken(token: string): Promise<AuthUser | null> {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as UserPayload;
    if (decoded.id) {
      const user = await db
        .select(getTableColumns(users))
        .from(users)
        .where(and(eq(users.id, decoded.id)))
        .get();
      if (user) {
        const { password: _, ...authUser } = user;
        return authUser;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export type AuthUser = Omit<User, 'password'>;
