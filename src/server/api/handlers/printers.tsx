/* eslint-disable node/prefer-global/process */
import type { PrintSettings } from './print-settings';
import type { ReceiptCopy } from '@/lib/receipt-copy';
import { ORPCError } from '@orpc/server';
import { app, BrowserWindow } from 'electron';
import z from 'zod';
import { mergeReceiptCopy } from '@/lib/receipt-copy';
import { SAMPLE_RECEIPT_INVOICE } from '@/lib/sample-receipt';
import { authMiddleware, requirePermission } from '@/server/api/middleware';
import { logError, logInfo, readLogTail } from '@/server/utils/logger';
import { printQueue } from '@/server/utils/print-queue';
import { matchPrinterName, printToPdf } from '@/server/utils/print-react-to-pdf';
import { InvoicePrint } from './invoice-templates/invoice-print';
import { PayslipPrint } from './invoice-templates/payslip-print';
import { buildPayslipPrintPayload } from './payroll';
import { buildInvoicePrintPayload } from './invoices';
import {
  getHostBrandingName,
  printSettingsSchema,
  readPrintSettings,
  writePrintSettings,
} from './print-settings';

/*
 * Every procedure here runs on the HOST (network router). Clients never print
 * locally: they see the host's printers and every job prints on the host.
 */

function wrapPrintError(err: unknown): never {
  if (err instanceof ORPCError) throw err;

  const message = err instanceof Error ? err.message : String(err);
  logError('printers.print failed:', message);
  throw new ORPCError('INTERNAL_SERVER_ERROR', {
    message: message || 'خطا در چاپ',
    cause: err,
  });
}

async function listSystemPrinters() {
  const win = new BrowserWindow({ show: false });
  try {
    const printers = await win.webContents.getPrintersAsync();
    return printers.map((p) => ({
      name: p.name,
      displayName: p.displayName,
    }));
  } finally {
    win.destroy();
  }
}

async function resolveSettings(): Promise<{
  saved: boolean;
  settings: PrintSettings;
  copy: ReceiptCopy;
}> {
  const stored = await readPrintSettings();
  const settings = stored ?? { printerName: null, copy: {} };
  return {
    saved: stored !== null,
    settings,
    copy: mergeReceiptCopy(settings.copy, getHostBrandingName()),
  };
}

function requirePrinter(printerName: string | null): string {
  if (!printerName) {
    throw new ORPCError('BAD_REQUEST', {
      message:
        'هنوز چاپگری روی سیستم میزبان انتخاب نشده است. در تنظیمات → چاپ، چاپگر میزبان را انتخاب کنید.',
    });
  }
  return printerName;
}

/** Printers connected to the host. */
const list = authMiddleware.handler(async () => {
  try {
    const [printers, { settings }] = await Promise.all([listSystemPrinters(), resolveSettings()]);
    return { printers, printerName: settings.printerName };
  } catch (err) {
    wrapPrintError(err);
  }
});

/** Shared print settings (printer + receipt text), merged with defaults. */
const getSettings = authMiddleware.handler(async () => {
  const { saved, settings, copy } = await resolveSettings();
  return {
    saved,
    printerName: settings.printerName,
    stored: settings.copy,
    copy,
    brandingName: getHostBrandingName(),
  };
});

const saveSettings = requirePermission('api:print:settings')
  .input(printSettingsSchema)
  .handler(async ({ input, context }) => {
    const saved = await writePrintSettings(input);
    logInfo('printers.saveSettings', {
      by: context.user?.username ?? null,
      printerName: saved.printerName,
    });
    return { success: true as const, settings: saved };
  });

/** Print an invoice on the host printer. The host loads the invoice itself. */
const printInvoice = requirePermission('api:print')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
    }),
  )
  .handler(async ({ input, context }) => {
    const payload = await buildInvoicePrintPayload(input.id);
    const { settings, copy } = await resolveSettings();
    const printerName = requirePrinter(settings.printerName);

    logInfo('printers.printInvoice queued', {
      invoiceId: input.id,
      by: context.user?.username ?? null,
      printerName,
      queued: printQueue.pending,
    });

    try {
      await printQueue.run(() =>
        printToPdf(
          <InvoicePrint
            {...payload}
            storeName={copy.storeName}
            headerSubtitle={copy.headerSubtitle}
            itemsLabel={copy.itemsLabel}
            footerNote={copy.footerNote}
            footerThanks={copy.footerThanks}
            showDescription={copy.showDescription}
          />,
          { silent: true, deviceName: printerName },
          { useAradFont: true, pageFormat: 'thermal80' },
        ),
      );
      logInfo('printers.printInvoice done', { invoiceId: input.id, printerName });
      return { success: true as const, printerName };
    } catch (err) {
      wrapPrintError(err);
    }
  });

/** Payslip (فرم حقوق) on the host printer — one copy for the employee, optionally one for the store. */
const printPayslip = requirePermission('api:print')
  .input(
    z.object({
      id: z.coerce.number().int().min(1),
      copies: z.coerce.number().int().min(1).max(2).default(1),
    }),
  )
  .handler(async ({ input, context }) => {
    const payload = await buildPayslipPrintPayload(input.id);
    const { settings, copy } = await resolveSettings();
    const printerName = requirePrinter(settings.printerName);
    const copyLabels = input.copies === 2 ? ['نسخه کارمند', 'نسخه فروشگاه'] : ['نسخه کارمند'];

    logInfo('printers.printPayslip queued', {
      payslipId: input.id,
      copies: copyLabels.length,
      by: context.user?.username ?? null,
      printerName,
    });

    try {
      for (const copyLabel of copyLabels) {
        await printQueue.run(() =>
          printToPdf(
            <PayslipPrint {...payload} copyLabel={copyLabel} storeName={copy.storeName} />,
            { silent: true, deviceName: printerName },
            { useAradFont: true, pageFormat: 'thermal80' },
          ),
        );
      }
      return { success: true as const, printerName };
    } catch (err) {
      wrapPrintError(err);
    }
  });

const getDiagnostics = requirePermission('api:diagnostics').handler(async () => {
  const [printers, { settings }] = await Promise.all([listSystemPrinters(), resolveSettings()]);
  const saved = settings.printerName;
  const resolvedName = saved ? (matchPrinterName(saved, printers) ?? null) : null;

  return {
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron ?? null,
    appVersion: app.getVersion(),
    printers,
    savedPrinterName: saved,
    resolvedPrinterName: resolvedName,
    printerResolved: saved ? resolvedName != null : false,
    queuedJobs: printQueue.pending,
    thermalBackend:
      process.platform === 'win32'
        ? 'windows-winspool-raw'
        : process.platform === 'darwin' || process.platform === 'linux'
          ? 'cups-lp-raw'
          : 'unsupported',
  };
});

const getLocalLogs = requirePermission('api:diagnostics')
  .input(
    z
      .object({
        maxLines: z.coerce.number().int().min(20).max(500).default(200),
      })
      .optional(),
  )
  .handler(async ({ input }) => {
    const { path, content, lineCount } = readLogTail(input?.maxLines ?? 200);
    return { path, content, lineCount };
  });

/** Sample receipt on the host printer (saved one, or an explicit choice before saving). */
const testPrint = requirePermission('api:print:settings')
  .input(
    z
      .object({
        printerName: z.string().min(1).optional(),
      })
      .optional(),
  )
  .handler(async ({ input, context }) => {
    const { settings, copy } = await resolveSettings();
    const printerName = requirePrinter(input?.printerName?.trim() || settings.printerName);
    logInfo('printers.testPrint', {
      printerName,
      by: context.user?.username ?? null,
      platform: process.platform,
    });

    try {
      await printQueue.run(() =>
        printToPdf(
          <InvoicePrint
            {...SAMPLE_RECEIPT_INVOICE}
            storeName={copy.storeName}
            headerSubtitle="چاپ آزمایشی"
            itemsLabel="اقلام"
            footerNote="این یک رسید تست عیب‌یابی است."
            footerThanks="با تشکر"
            showDescription={false}
          />,
          { silent: true, deviceName: printerName },
          { useAradFont: true, pageFormat: 'thermal80' },
        ),
      );
      return { success: true as const, printerName };
    } catch (err) {
      wrapPrintError(err);
    }
  });

export default {
  list,
  getSettings,
  saveSettings,
  printInvoice,
  printPayslip,
  getDiagnostics,
  getLocalLogs,
  testPrint,
};
