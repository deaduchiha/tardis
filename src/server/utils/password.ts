import { randomBytes, scryptSync } from 'node:crypto';
import { customType } from 'drizzle-orm/sqlite-core';

export const passwordText = customType<{ data: string }>({
  dataType() {
    return 'text';
  },
  fromDriver(value: unknown) {
    return value as string;
  },
  toDriver(value: string) {
    return hashPassword(value);
  },
});

/**
 * Hash a password using scrypt with a random salt
 * @param password - The plain text password to hash
 * @returns The hashed password in the format "salt:hash"
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Verify a plain text password against a hashed password
 * @param plainPassword - The plain text password to verify
 * @param hashedPassword - The hashed password from the database (format: "salt:hash")
 * @returns True if the password matches, false otherwise
 */
export function verifyPassword(plainPassword: string, hashedPassword: string): boolean {
  const [salt, hash] = hashedPassword.split(':');
  const hashToVerify = scryptSync(plainPassword, salt, 64).toString('hex');
  return hash === hashToVerify;
}
