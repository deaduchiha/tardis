/**
 * Import customers from contacts.vcf (optional manual run).
 * Uses the same one-time logic as app setup: if already imported, skips.
 *
 * Usage: bun run import:contacts [path/to/contacts.vcf]
 * Default VCF path: contacts.vcf next to DB file, or in project root.
 */

import fs from 'node:fs'
import process from 'node:process'
import { createClient } from '@libsql/client/node'
import { drizzle } from 'drizzle-orm/libsql/node'
import * as schema from '../src/server/db/schema'
import { getDefaultContactsVcfPath, runContactsImport } from '../src/server/db/seed-contacts'
import { getDbPaths } from '../src/server/utils/platform-dir'

if (!process.env.VITE_APP_NAME) {
  process.env.VITE_APP_NAME = 'Stock Store'
}

async function main() {
  const vcfPath = process.argv[2] ?? getDefaultContactsVcfPath()
  if (vcfPath && !fs.existsSync(vcfPath)) {
    console.error('VCF file not found:', vcfPath)
    process.exit(1)
  }

  const dbPath = getDbPaths()
  const client = createClient({ url: `file:${dbPath}` })
  const db = drizzle(client, { schema, casing: 'camelCase' })

  const result = await runContactsImport(db, vcfPath)
  client.close()

  if (result.ran) {
    console.log(`Contacts import done. Inserted: ${result.inserted}.`)
  }
  else {
    console.log('Contacts already imported earlier, or no contacts.vcf found. Nothing to do.')
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
