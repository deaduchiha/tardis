import type { StoredReceiptCopy } from '@/lib/receipt-copy';
import { eq } from 'drizzle-orm';
import z from 'zod';
import { db } from '@/server/db';
import { appSettings } from '@/server/db/schema';

/** Shared print configuration, stored once on the host for every PC. */
export interface PrintSettings {
  /** Host printer used for all receipts; null = not chosen yet */
  printerName: string | null;
  copy: StoredReceiptCopy;
}

export const PRINT_SETTINGS_KEY = 'print';
export const FALLBACK_STORE_NAME = 'تاردیس';

export const storedReceiptCopySchema = z.object({
  headerSubtitle: z.string().max(200).optional(),
  itemsLabel: z.string().max(100).optional(),
  footerNote: z.string().max(500).optional(),
  footerThanks: z.string().max(200).optional(),
  showDescription: z.boolean().optional(),
  storeNameOverride: z.string().max(100).optional(),
});

export const printSettingsSchema = z.object({
  printerName: z.string().trim().max(256).nullable(),
  copy: storedReceiptCopySchema,
});

let brandingNameProvider: () => string = () => FALLBACK_STORE_NAME;

/** Main process registers the host's branding display name (app-config lives outside src/server). */
export function setBrandingNameProvider(provider: () => string) {
  brandingNameProvider = provider;
}

export function getHostBrandingName(): string {
  try {
    return brandingNameProvider()?.trim() || FALLBACK_STORE_NAME;
  } catch {
    return FALLBACK_STORE_NAME;
  }
}

/** Parse a stored JSON value; tolerant of corrupt / partial rows. */
export function parsePrintSettings(raw: string | null | undefined): PrintSettings | null {
  if (!raw) return null;
  try {
    const result = printSettingsSchema.safeParse(JSON.parse(raw));
    if (!result.success) return null;
    return {
      printerName: result.data.printerName?.trim() || null,
      copy: result.data.copy,
    };
  } catch {
    return null;
  }
}

/** Saved settings, or null when nothing has been configured on the host yet. */
export async function readPrintSettings(): Promise<PrintSettings | null> {
  const row = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, PRINT_SETTINGS_KEY))
    .get();
  return parsePrintSettings(row?.value);
}

export async function writePrintSettings(settings: PrintSettings): Promise<PrintSettings> {
  const value = JSON.stringify({
    printerName: settings.printerName?.trim() || null,
    copy: settings.copy,
  });
  await db
    .insert(appSettings)
    .values({ key: PRINT_SETTINGS_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } })
    .run();
  return parsePrintSettings(value)!;
}
