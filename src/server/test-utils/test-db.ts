import type { AppDb } from '@/server/services/purchases';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { drizzle } from 'drizzle-orm/libsql/node';
import * as schema from '@/server/db/schema';

const MIGRATIONS = join(import.meta.dirname, '../db/migrations');

/**
 * A real SQLite database (temp file, all migrations applied) for service tests.
 * A file is used instead of :memory: because libsql transactions open a new connection.
 */
export async function createTestDb(): Promise<{ db: AppDb; cleanup: () => void }> {
  const dir = fs.mkdtempSync(join(tmpdir(), 'tardis-test-db-'));
  const db = drizzle({
    connection: { url: `file:${join(dir, 'test.db')}` },
    casing: 'camelCase',
    schema,
  });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return {
    db,
    cleanup: () => {
      db.$client.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
