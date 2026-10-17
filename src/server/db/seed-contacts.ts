/**
 * One-time import of customers from contacts.txt during app setup.
 * Only runs if the import flag is not set; never re-imports.
 *
 * File format (one contact per line):
 *   name | phone
 * Lines starting with # and blank lines are ignored.
 */

import type { LibSQLDatabase } from 'drizzle-orm/libsql/driver-core';
import type * as schema from './schema';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { eq } from 'drizzle-orm';
import { splitFullName } from '@/lib/customer-name';
import { logError, logInfo } from '@/server/utils/logger';
import { getDbPaths } from '@/server/utils/platform-dir';
import { customers, seedFlags } from './schema';

const CONTACTS_IMPORT_FLAG = 'contacts_imported';
const LEGACY_CONTACTS_IMPORT_FLAG = 'contacts_vcf_imported';

/** Normalize to Iranian mobile 09xxxxxxxxx (11 chars). Returns null if not a valid Iran mobile. */
export function normalizeIranMobile(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('9')) return `0${digits}`;
  if (digits.length === 11 && digits.startsWith('09')) return digits;
  if (digits.length === 12 && digits.startsWith('98')) {
    const rest = digits.slice(2);
    if (rest.startsWith('9') && rest.length === 10) return `0${rest}`;
  }
  if (digits.length === 11 && digits.startsWith('98')) {
    const rest = digits.slice(2);
    if (rest.startsWith('9')) return `0${rest}`;
  }
  return null;
}

/** Parse contacts.txt content into name + phone entries. */
export function parseContactsTxt(content: string): { name: string; phone: string }[] {
  const results: { name: string; phone: string }[] = [];

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const sep = line.includes('|') ? '|' : line.includes('\t') ? '\t' : null;
    if (!sep) continue;

    const [namePart, ...phoneParts] = line.split(sep);
    const name = namePart?.trim() ?? '';
    const phone = phoneParts.join(sep).trim();
    if (name && phone) results.push({ name, phone });
  }

  return results;
}

/**
 * Resolve path to contacts.txt.
 * Priority:
 * 1) Next to DB file (user-provided/overridden)
 * 2) Packaged app resources (for installed Windows/macOS/Linux builds)
 * 3) Current working directory (primarily for development)
 */
export function getDefaultContactsTxtPath(): string {
  const dbPath = getDbPaths();
  const nextToDb = path.join(path.dirname(dbPath), 'contacts.txt');
  if (fs.existsSync(nextToDb)) return nextToDb;

  const inResources = path.join(process.resourcesPath, 'contacts.txt');
  if (typeof process.resourcesPath === 'string' && fs.existsSync(inResources)) return inResources;

  return path.join(process.cwd(), 'contacts.txt');
}

/**
 * If contacts have not been imported yet and contacts.txt exists, import once and set the flag.
 * Safe to call on every app startup; runs only once per database (migration-style).
 * Never throws: logs errors and returns so install/startup never crashes.
 */
export async function runContactsImport(
  db: LibSQLDatabase<typeof schema>,
  contactsPath?: string,
): Promise<{ ran: boolean; inserted: number }> {
  try {
    const existing = await db
      .select()
      .from(seedFlags)
      .where(eq(seedFlags.flag, CONTACTS_IMPORT_FLAG))
      .get();
    if (existing) return { ran: false, inserted: 0 };

    const legacy = await db
      .select()
      .from(seedFlags)
      .where(eq(seedFlags.flag, LEGACY_CONTACTS_IMPORT_FLAG))
      .get();
    if (legacy) {
      await db.insert(seedFlags).values({ flag: CONTACTS_IMPORT_FLAG }).onConflictDoNothing().run();
      return { ran: false, inserted: 0 };
    }

    const filePath = contactsPath ?? getDefaultContactsTxtPath();
    if (!fs.existsSync(filePath)) return { ran: false, inserted: 0 };

    const content = fs.readFileSync(filePath, 'utf-8');
    const entries = parseContactsTxt(content);

    const toInsert: { firstName: string; lastName: string; phone: string; isPartner: boolean }[] =
      [];
    const seenPhones = new Set<string>();

    for (const { name, phone } of entries) {
      const normalized = normalizeIranMobile(phone);
      if (!normalized || seenPhones.has(normalized)) continue;
      seenPhones.add(normalized);
      const { firstName, lastName } = splitFullName(name.trim() || 'بدون نام');
      toInsert.push({
        firstName,
        lastName,
        phone: normalized,
        isPartner: name.toLowerCase().includes('hamkar'),
      });
    }

    let inserted = 0;
    for (const row of toInsert) {
      try {
        await db
          .insert(customers)
          .values({
            firstName: row.firstName,
            lastName: row.lastName,
            phone: row.phone,
            isPartner: row.isPartner,
          })
          .onConflictDoNothing({ target: customers.phone })
          .run();
        inserted += 1;
      } catch {
        // duplicate or error, skip
      }
    }

    await db.insert(seedFlags).values({ flag: CONTACTS_IMPORT_FLAG }).run();
    logInfo('Contacts import completed', { inserted });
    return { ran: true, inserted };
  } catch (err) {
    logError('Contacts import error', err);
    return { ran: false, inserted: 0 };
  }
}
