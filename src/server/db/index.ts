import type { Client } from '@libsql/client'
import type { LibSQLDatabase } from 'drizzle-orm/libsql/driver-core'
import { join } from 'node:path'
import process from 'node:process'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { drizzle } from 'drizzle-orm/libsql/node'
import { users } from '@/server/db/schema'
import { getDbPaths } from '@/server/utils/platform-dir'
import * as schema from './schema'
import { runContactsImport } from './seed-contacts'

// eslint-disable-next-line import/no-mutable-exports
export let db: LibSQLDatabase<typeof schema> & {
  $client: Client
}

function getMigrationsPath() {
  if (import.meta.env?.DEV) {
    return join(import.meta.dirname, '../../src/server/db/migrations')
  }
  else {
    // Production: use resources folder specified in electron-builder.yml
    return join(process.resourcesPath, 'migrations')
  }
}

export async function initializeDb() {
  db = drizzle({
    connection: {
      url: `file:${getDbPaths()}`,
    },
    casing: 'camelCase',
    schema,
  })
  await migrate(db, { migrationsFolder: getMigrationsPath() }).catch((err) => {
    console.error('Migration failed:', err)
    throw err
  })
  await db.insert(users).values({
    name: 'admin',
    username: 'admin',
    password: 'admin123',
    phoneNumber: '09120000000',
    birthDate: new Date('1990-01-01'),
    gender: 'male',
  }).onConflictDoNothing().run()

  await runContactsImport(db).catch((err) => {
    console.error('Contacts import failed:', err)
  })
}
