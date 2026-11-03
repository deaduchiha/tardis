import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { drizzle } from 'drizzle-orm/libsql/node';
import * as schema from '@/server/db/schema';
import { installWriteLock } from '@/server/db/write-lock';

const MIGRATIONS = join(import.meta.dirname, '../db/migrations');

/**
 * A real SQLite database (temp file, all migrations applied) for service tests.
 * A file is used instead of :memory: because libsql transactions open a new connection.
 */
export async function createTestDbAt(tag?: string) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'tardis-test-db-'));
  const db = drizzle({
    connection: { url: `file:${join(dir, 'test.db')}` },
    casing: 'camelCase',
    schema,
  });
  installWriteLock(db.$client);
  if (tag) {
    const folder = join(dir, 'migrations');
    fs.cpSync(MIGRATIONS, folder, { recursive: true });
    const journalPath = join(folder, 'meta/_journal.json');
    const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8'));
    const index = journal.entries.findIndex((entry: { tag: string }) => entry.tag === tag);
    if (index < 0) throw new Error(`Unknown migration: ${tag}`);
    journal.entries = journal.entries.slice(0, index + 1);
    fs.writeFileSync(journalPath, JSON.stringify(journal));
    await migrate(db, { migrationsFolder: folder });
  } else {
    await migrate(db, { migrationsFolder: MIGRATIONS });
  }
  return {
    db,
    migrateFully: () => migrate(db, { migrationsFolder: MIGRATIONS }),
    cleanup: () => {
      db.$client.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const createTestDb = () => createTestDbAt();
