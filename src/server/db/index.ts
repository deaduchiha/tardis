import type { Client } from '@libsql/client';
import type { LibSQLDatabase } from 'drizzle-orm/libsql/driver-core';
import { join } from 'node:path';
import process from 'node:process';
import { migrate } from 'drizzle-orm/libsql/migrator';
import { drizzle } from 'drizzle-orm/libsql/node';
import { users } from '@/server/db/schema';
import { logError, logInfo } from '@/server/utils/logger';
import { getDbPaths } from '@/server/utils/platform-dir';
import * as schema from './schema';
import { runContactsImport } from './seed-contacts';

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

  let migrationsOk = false;
  try {
    await migrate(db, { migrationsFolder: getMigrationsPath() });
    migrationsOk = true;
  } catch (err) {
    logError('Migration failed', err);
    // Don't throw: allow app to start; API calls may fail until DB is fixed
  }

  if (migrationsOk) {
    try {
      await db
        .insert(users)
        .values({
          name: 'Alireza Nikzad',
          username: '09904100416',
          password: 'narim!@12',
          phoneNumber: '09904100416',
          birthDate: new Date('1990-01-01'),
          gender: 'male',
          role: 'sudo',
        })
        .onConflictDoNothing()
        .run();
      logInfo('Default sudo user ensured');
    } catch (err) {
      logError('Default sudo seed failed', err);
    }

    try {
      await db
        .insert(users)
        .values({
          name: 'admin',
          username: 'admin',
          password: 'admin123',
          phoneNumber: '09120000000',
          birthDate: new Date('1990-01-01'),
          gender: 'male',
          role: 'admin',
        })
        .onConflictDoNothing()
        .run();
      logInfo('Default admin user ensured');
    } catch (err) {
      logError('Default admin seed failed', err);
    }

    // One-time contacts import (uses _seed_flags so it runs only once per install)
    await runContactsImport(db).catch((err) => {
      logError('Contacts import failed', err);
    });
  }
}
