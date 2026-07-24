/**
 * Export customers from a SQLite DB into contacts.txt
 * Usage: bun run scripts/export-contacts-from-db.ts [dbPath] [outPath]
 */

import fs from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { createClient } from '@libsql/client/node'
import envPaths from 'env-paths'

const appName = process.env.VITE_APP_NAME || 'Stock Store'
const defaultDbPath = join(envPaths(appName, { suffix: '' }).data, `${appName}.db`)
const dbPath = process.argv[2] ?? defaultDbPath
const outPath = process.argv[3] ?? join(process.cwd(), 'contacts.txt')

if (!fs.existsSync(dbPath)) {
  console.error('Database not found:', dbPath)
  process.exit(1)
}

const client = createClient({ url: `file:${dbPath}` })

const customers = await client.execute(
  `SELECT
    trim(coalesce(firstName, '') || ' ' || coalesce(lastName, '')) AS name,
    phone
  FROM customers
  WHERE phone IS NOT NULL AND length(trim(phone)) > 0
  ORDER BY firstName COLLATE NOCASE, lastName COLLATE NOCASE`,
)

const lines = ['# name | phone']
const seen = new Set<string>()

for (const row of customers.rows) {
  const name = String(row.name ?? '').trim().replace(/\s+/g, ' ') || 'بدون نام'
  const phone = String(row.phone ?? '').trim()
  if (!phone || seen.has(phone))
    continue
  seen.add(phone)
  lines.push(`${name} | ${phone}`)
}

fs.writeFileSync(outPath, `${lines.join('\n')}\n`)
client.close()

console.log(`Exported ${lines.length - 1} customers from ${dbPath}`)
console.log(`Wrote ${outPath}`)
