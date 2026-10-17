/**
 * Import customers from contacts.txt (optional manual run).
 * Uses the same one-time logic as app setup: if already imported, skips.
 *
 * Usage: bun run import:contacts [path/to/contacts.txt]
 * Default path: contacts.txt next to DB file, or in project root.
 */

import fs from 'node:fs';
import process from 'node:process';
import { createClient } from '@libsql/client/node';
import { drizzle } from 'drizzle-orm/libsql/node';
import * as schema from '../src/server/db/schema';
import { getDefaultContactsTxtPath, runContactsImport } from '../src/server/db/seed-contacts';
import { getDbPaths } from '../src/server/utils/platform-dir';

if (!process.env.VITE_APP_NAME) {
  process.env.VITE_APP_NAME = 'Stock Store';
}

async function main() {
  const contactsPath = process.argv[2] ?? getDefaultContactsTxtPath();
  if (contactsPath && !fs.existsSync(contactsPath)) {
    console.error('Contacts file not found:', contactsPath);
    process.exit(1);
  }

  const dbPath = getDbPaths();
  const client = createClient({ url: `file:${dbPath}` });
  const db = drizzle(client, { schema, casing: 'camelCase' });

  const result = await runContactsImport(db, contactsPath);
  client.close();

  if (result.ran) {
    console.log(`Contacts import done. Inserted: ${result.inserted}.`);
  } else {
    console.log('Contacts already imported earlier, or no contacts.txt found. Nothing to do.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
