/**
 * One-time import of customers from contacts.vcf during app setup.
 * Only runs if the flag contacts_vcf_imported is not set; never re-imports.
 */

import type { LibSQLDatabase } from 'drizzle-orm/libsql/driver-core'
import type * as schema from './schema'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { eq } from 'drizzle-orm'
import { logError, logInfo } from '@/server/utils/logger'
import { getDbPaths } from '@/server/utils/platform-dir'
import { customers, seedFlags } from './schema'

const CONTACTS_IMPORT_FLAG = 'contacts_vcf_imported'

/** Normalize to Iranian mobile 09xxxxxxxxx (11 chars). Returns null if not a valid Iran mobile. */
export function normalizeIranMobile(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 10 && digits.startsWith('9'))
    return `0${digits}`
  if (digits.length === 11 && digits.startsWith('09'))
    return digits
  if (digits.length === 12 && digits.startsWith('98')) {
    const rest = digits.slice(2)
    if (rest.startsWith('9') && rest.length === 10)
      return `0${rest}`
  }
  if (digits.length === 11 && digits.startsWith('98')) {
    const rest = digits.slice(2)
    if (rest.startsWith('9'))
      return `0${rest}`
  }
  return null
}

/** Parse VCF content into name + phone entries. */
export function parseVcf(content: string): { name: string, phone: string }[] {
  const blocks = content.split(/\r?\nBEGIN:VCARD\r?\n/i).filter(Boolean)
  const results: { name: string, phone: string }[] = []

  for (const block of blocks) {
    const lines = block.split(/\r?\n/)
    let name = ''
    let phone = ''

    for (const line of lines) {
      if (line.startsWith('FN:')) {
        name = line.slice(3).trim()
      }
      else if (/^(?:item\d+\.)?TEL[^:]*:/i.test(line)) {
        const value = line.replace(/^[^:]+:/, '').trim()
        if (value && !phone)
          phone = value
      }
      else if (line.startsWith('TEL;') || line.startsWith('TEL:')) {
        const value = line.replace(/^[^:]+:/, '').trim()
        if (value && !phone)
          phone = value
      }
    }

    if (name && phone)
      results.push({ name, phone })
  }

  return results
}

/**
 * Resolve path to contacts.vcf.
 * Priority:
 * 1) Next to DB file (user-provided/overridden)
 * 2) Packaged app resources (for installed Windows/macOS/Linux builds)
 * 3) Current working directory (primarily for development)
 */
export function getDefaultContactsVcfPath(): string {
  const dbPath = getDbPaths()
  const nextToDb = path.join(path.dirname(dbPath), 'contacts.vcf')
  if (fs.existsSync(nextToDb))
    return nextToDb

  // In packaged Electron builds, contacts.vcf can be shipped in the resources folder
  // (e.g. via electron-builder "extraResources"). This makes the one-time import
  // work on Windows/macOS/Linux installers without needing a manual file.

  const inResources = path.join(process.resourcesPath, 'contacts.vcf')
  if (fs.existsSync(inResources))
    return inResources

  // Fallback: look in the current working directory (handy for development)
  return path.join(process.cwd(), 'contacts.vcf')
}

/**
 * If contacts_vcf_imported is not set and contacts.vcf exists, import once and set the flag.
 * Safe to call on every app startup; runs only once per database (migration-style).
 * Never throws: logs errors and returns so install/startup never crashes.
 */
export async function runContactsImport(
  db: LibSQLDatabase<typeof schema>,
  vcfPath?: string,
): Promise<{ ran: boolean, inserted: number }> {
  try {
    const existing = await db.select().from(seedFlags).where(eq(seedFlags.flag, CONTACTS_IMPORT_FLAG)).get()
    if (existing)
      return { ran: false, inserted: 0 }

    const filePath = vcfPath ?? getDefaultContactsVcfPath()
    if (!fs.existsSync(filePath))
      return { ran: false, inserted: 0 }

    const content = fs.readFileSync(filePath, 'utf-8')
    const entries = parseVcf(content)

    const toInsert: { name: string, phone: string, isPartner: boolean }[] = []
    const seenPhones = new Set<string>()

    for (const { name, phone } of entries) {
      const normalized = normalizeIranMobile(phone)
      if (!normalized || seenPhones.has(normalized))
        continue
      seenPhones.add(normalized)
      toInsert.push({
        name: name.trim() || 'بدون نام',
        phone: normalized,
        isPartner: name.toLowerCase().includes('hamkar'),
      })
    }

    let inserted = 0
    for (const row of toInsert) {
      try {
        await db.insert(customers).values({
          name: row.name,
          phone: row.phone,
          isPartner: row.isPartner,
        }).onConflictDoNothing({ target: customers.phone }).run()
        inserted += 1
      }
      catch {
        // duplicate or error, skip
      }
    }

    await db.insert(seedFlags).values({ flag: CONTACTS_IMPORT_FLAG }).run()
    logInfo('Contacts import completed', { inserted })
    return { ran: true, inserted }
  }
  catch (err) {
    logError('Contacts import error', err)
    return { ran: false, inserted: 0 }
  }
}
