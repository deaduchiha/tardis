import type { Client } from '@libsql/client';
import type { LibSQLDatabase } from 'drizzle-orm/libsql/driver-core';
import { join } from 'node:path';
import process from 'node:process';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { drizzle } from 'drizzle-orm/libsql/node';
import { logError } from '@/server/utils/logger';
import { getDbPaths } from '@/server/utils/platform-dir';
import * as schema from './schema';
import { runContactsImport } from './seed-contacts';
import { installWriteLock } from './write-lock';

// eslint-disable-next-line import/no-mutable-exports
export let db: LibSQLDatabase<typeof schema> & {
  $client: Client;
};

function getMigrationsPath() {
  if (import.meta.env?.DEV) {
    return join(import.meta.dirname, '../../src/server/db/migrations');
  } else {
    // Production: use resources folder specified in electron-builder.yml
    return join(process.resourcesPath, 'migrations');
  }
}

export async function initializeDb() {
  db = drizzle({
    connection: {
      url: `file:${getDbPaths()}`,
    },
    casing: 'camelCase',
    schema,
  });
  installWriteLock(db.$client);

  try {
    await migrate(db, { migrationsFolder: getMigrationsPath() });
  } catch (err) {
    logError('Migration failed', err);
    // Never serve a half-upgraded database: the caller must not start the API
    throw new Error('Database migration failed', { cause: err });
  }

  // One-time contacts import (uses _seed_flags so it runs only once per install)
  await runContactsImport(db).catch((err) => {
    logError('Contacts import failed', err);
  });
}
