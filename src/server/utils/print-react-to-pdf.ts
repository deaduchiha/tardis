/* eslint-disable node/prefer-global/buffer */
/* eslint-disable node/prefer-global/process */
import type { Rectangle, WebContentsPrintOptions } from 'electron';
import type { ReactNode } from 'react';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { ORPCError } from '@orpc/server';
import { createGenerator } from '@unocss/core';
import presetWind4 from '@unocss/preset-wind4';
import { defu } from 'defu';
import { app, BrowserWindow, nativeImage } from 'electron';
import { renderToStaticMarkup } from 'react-dom/server';
import { printEscPosViaWindows } from '@/server/utils/print-escpos-windows';
import { pngToEscPosRaster, THERMAL_DOTS_PER_LINE } from '@/server/utils/thermal-escpos';

const execFileAsync = promisify(execFile);

export type PrintPageFormat = 'a5' | 'thermal80';

/** Arad TTF files used for receipt raster rendering. */
const ARAD_PRINT_FONTS = [
  { file: 'Arad-Regular.ttf', weight: 400 },
  { file: 'Arad-Medium.ttf', weight: 500 },
  { file: 'Arad-SemiBold.ttf', weight: 600 },
  { file: 'Arad-Bold.ttf', weight: 700 },
] as const;

function getAradFontsDir() {
  const candidates = process.env.ELECTRON_RENDERER_URL
    ? [join(app.getAppPath(), 'src', 'public', 'fonts')]
    : [
        join(app.getAppPath(), 'dist-electron', 'renderer', 'fonts'),
        join(app.getAppPath(), 'src', 'public', 'fonts'),
      ];

  for (const dir of candidates) {
    if (existsSync(join(dir, 'Arad-Regular.ttf'))) return dir;
  }

  return candidates[0];
}

function getAradPrintFontCss() {
  return ARAD_PRINT_FONTS.map(
    ({ file, weight }) =>
      `@font-face{font-family:'Arad';src:url('${file}') format('truetype');font-weight:${weight};font-style:normal;font-display:swap;}`,
  ).join('');
}

async function prepareReceiptRenderFiles(
  content: ReactNode,
  pageFormat: PrintPageFormat,
  useAradFont: boolean,
) {
  const dir = join(tmpdir(), 'tardis-print', `job-${randomUUID()}`);
  await mkdir(dir, { recursive: true });

  let template = renderToStaticMarkup(content);
  template = template.replaceAll('&amp;', '&');

  const uno = await createGenerator({ presets: [presetWind4] });
  const { css } = await uno.generate(template);

  const fontFamily = useAradFont ? 'Arad,Tahoma,sans-serif' : "Tahoma,'Segoe UI',Arial,sans-serif";

  if (useAradFont) {
    const fontsDir = getAradFontsDir();
    for (const { file } of ARAD_PRINT_FONTS) {
      const src = join(fontsDir, file);
      if (existsSync(src)) await writeFile(join(dir, file), readFileSync(src));
    }
  }

  const html = template.replace(
    '</head>',
    `<style>${getPageStyles(pageFormat, useAradFont)}</style>
    <style>${useAradFont ? getAradPrintFontCss() : ''}</style>
    <style>body{font-family:${fontFamily};}${css}</style></head>`,
  );

  const htmlPath = join(dir, 'receipt.html');
  await writeFile(htmlPath, html, 'utf8');
  return { dir, htmlPath };
}

function getPageStyles(format: PrintPageFormat, useAradFont = false) {
  const fontFamily = useAradFont ? 'Arad,Tahoma,sans-serif' : "Tahoma,'Segoe UI',Arial,sans-serif";

  if (format === 'thermal80') {
    return `@page{margin:0;}
html,body{width:${THERMAL_DOTS_PER_LINE}px;max-width:${THERMAL_DOTS_PER_LINE}px;margin:0;padding:0;background:#fff;font-family:${fontFamily};-webkit-font-smoothing:antialiased;}
[data-receipt]{width:${THERMAL_DOTS_PER_LINE}px;max-width:${THERMAL_DOTS_PER_LINE}px;margin:0;padding:16px 16px 72px;box-sizing:border-box;background:#fff;}`;
  }
  return '@page{size:A5;margin:12px;}';
}

async function waitForFonts(win: BrowserWindow) {
  await win.webContents.executeJavaScript(`
    (document.fonts?.ready ?? Promise.resolve())
  `);
}

async function waitForLayout(win: BrowserWindow) {
  await win.webContents.executeJavaScript(`
    new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  `);
}

function resolvePrinterName(requested: string | undefined, printers: Electron.PrinterInfo[]) {
  const trimmed = requested?.trim();
  if (!trimmed) return undefined;

  const exact = printers.find((p) => p.name === trimmed);
  if (exact) return exact.name;

  const byDisplay = printers.find((p) => p.displayName === trimmed);
  if (byDisplay) return byDisplay.name;

  const lower = trimmed.toLowerCase();
  return printers.find(
    (p) =>
      p.name.toLowerCase().includes(lower) ||
      p.displayName.toLowerCase().includes(lower) ||
      lower.includes(p.name.toLowerCase()),
  )?.name;
}

/** Public helper for diagnostics / matching saved printer names. */
export function matchPrinterName(
  requested: string | undefined,
  printers: Array<{ name: string; displayName?: string | null }>,
) {
  const trimmed = requested?.trim();
  if (!trimmed) return undefined;

  const exact = printers.find((p) => p.name === trimmed);
  if (exact) return exact.name;

  const byDisplay = printers.find((p) => (p.displayName ?? '') === trimmed);
  if (byDisplay) return byDisplay.name;

  const lower = trimmed.toLowerCase();
  return printers.find(
    (p) =>
      p.name.toLowerCase().includes(lower) ||
      (p.displayName ?? '').toLowerCase().includes(lower) ||
      lower.includes(p.name.toLowerCase()),
  )?.name;
}

function buildPrintOptions(
  printOptions: WebContentsPrintOptions,
  printers: Electron.PrinterInfo[],
): WebContentsPrintOptions {
  const merged = defu(printOptions, { silent: true }) as WebContentsPrintOptions;
  const opts: WebContentsPrintOptions = { silent: merged.silent };

  if (printers.length === 0) opts.silent = false;

  const matched = resolvePrinterName(merged.deviceName, printers);
  if (matched) opts.deviceName = matched;
  else if (merged.deviceName?.trim()) opts.silent = false;

  return opts;
}

function printDirect(win: BrowserWindow, options: WebContentsPrintOptions) {
  return new Promise<void>((resolve, reject) => {
    win.webContents.print(options, (success, failureReason) => {
      if (success) {
        resolve();
      } else {
        reject(
          new ORPCError('INTERNAL_SERVER_ERROR', {
            message: failureReason || 'چاپ ناموفق بود',
          }),
        );
      }
    });
  });
}

async function listCupsPrinters(): Promise<string[]> {
  if (process.platform !== 'darwin' && process.platform !== 'linux') return [];

  try {
    const { stdout } = await execFileAsync('lpstat', ['-p']);
    return stdout
      .split('\n')
      .map((line) => line.match(/^printer\s+(\S+)/)?.[1])
      .filter((name): name is string => Boolean(name));
  } catch {
    return [];
  }
}

async function resolveCupsPrinterName(printerName?: string) {
  if (!printerName) return undefined;

  const queues = await listCupsPrinters();
  if (queues.length === 0) return printerName;

  if (queues.includes(printerName)) return printerName;

  const lower = printerName.toLowerCase();
  const caseMatch = queues.find((q) => q.toLowerCase() === lower);
  if (caseMatch) return caseMatch;

  const partial = queues.find(
    (q) => q.toLowerCase().includes(lower) || lower.includes(q.toLowerCase()),
  );
  return partial ?? printerName;
}

async function assertCupsPrinterReady(printerName: string) {
  if (process.platform !== 'darwin' && process.platform !== 'linux') return;

  let status = '';
  try {
    const { stdout } = await execFileAsync('lpstat', ['-p', printerName]);
    status = stdout;
  } catch {
    return;
  }

  if (/disabled|unable to send data/i.test(status)) {
    try {
      await execFileAsync('cupsenable', [printerName]);
    } catch {
      throw new ORPCError('BAD_REQUEST', {
        message:
          'چاپگر GAINSCHA غیرفعال است. کابل USB و روشن بودن چاپگر را بررسی کنید، سپس در System Settings → Printers آن را Resume کنید.',
      });
    }
  }
}

async function captureReceiptPng(win: BrowserWindow) {
  await waitForLayout(win);
  await waitForFonts(win);

  const rect = (await win.webContents.executeJavaScript(`
    (() => {
      const el = document.querySelector('[data-receipt]')
      if (!el) return null
      const r = el.getBoundingClientRect()
      return {
        x: Math.max(0, Math.floor(r.x)),
        y: Math.max(0, Math.floor(r.y)),
        width: Math.max(1, Math.ceil(r.width)),
        height: Math.max(1, Math.ceil(r.height)),
      }
    })()
  `)) as Rectangle | null;

  if (!rect || rect.width <= 0 || rect.height <= 0) {
    throw new ORPCError('INTERNAL_SERVER_ERROR', {
      message: 'اندازه‌گیری لایه رسید ناموفق بود. دوباره تلاش کنید.',
    });
  }

  try {
    const image = await win.webContents.capturePage(rect);
    return image.toPNG();
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    if (!reason.includes('UnknownVizError')) throw err;

    await waitForLayout(win);
    const image = await win.webContents.capturePage(rect);
    return image.toPNG();
  }
}

function normalizePngForThermal(png: Buffer) {
  const image = nativeImage.createFromBuffer(png);
  const size = image.getSize();
  if (size.width === THERMAL_DOTS_PER_LINE) return png;

  const scale = THERMAL_DOTS_PER_LINE / size.width;
  const targetHeight = Math.max(1, Math.round(size.height * scale));
  return image
    .resize({
      width: THERMAL_DOTS_PER_LINE,
      height: targetHeight,
      quality: 'best',
    })
    .toPNG();
}

/** Send ESC/POS raster + cut via CUPS (mac/linux) or Windows winspool RAW. */
async function printEscPosRaw(png: Buffer, printerName: string) {
  const normalizedPng = normalizePngForThermal(png);
  const escpos = pngToEscPosRaster(normalizedPng);
  const filePath = join(tmpdir(), `tardis-receipt-${randomUUID()}.bin`);
  await writeFile(filePath, escpos);

  try {
    if (process.platform === 'darwin' || process.platform === 'linux') {
      await assertCupsPrinterReady(printerName);
      const cupsName = await resolveCupsPrinterName(printerName);
      if (!cupsName) {
        throw new ORPCError('BAD_REQUEST', {
          message: `چاپگر «${printerName}» در CUPS یافت نشد. از تنظیمات، چاپگر GAINSCHA را دوباره انتخاب کنید.`,
        });
      }
      await execFileAsync('lp', ['-d', cupsName, '-o', 'raw', filePath]);
      return;
    }

    if (process.platform === 'win32') {
      await printEscPosViaWindows(filePath, printerName);
      return;
    }

    throw new ORPCError('BAD_REQUEST', {
      message: `چاپ حرارتی ESC/POS روی این سیستم‌عامل پشتیبانی نمی‌شود (${process.platform})`,
    });
  } finally {
    setTimeout(() => {
      void unlink(filePath).catch(() => {});
    }, 60_000);
  }
}

/**
 * Persian invoice printing for GAINSCHA / ESC/POS thermal:
 * 1. Render HTML with Arad TTF at native 576-dot width (203dpi).
 * 2. Capture as PNG raster (image-based — correct for RTL Persian).
 * 3. Convert to ESC/POS raster + auto-cut (stops paper feed).
 * 4. Send via CUPS raw (mac/linux) or Windows winspool RAW.
 */
async function printThermalRaster(content: ReactNode, printerName: string, useAradFont = true) {
  const { dir, htmlPath } = await prepareReceiptRenderFiles(content, 'thermal80', useAradFont);

  const renderWin = new BrowserWindow({
    show: false,
    width: THERMAL_DOTS_PER_LINE,
    height: 2400,
    paintWhenInitiallyHidden: true,
  });

  try {
    await renderWin.loadURL(pathToFileURL(htmlPath).href);
    await waitForFonts(renderWin);

    const receiptHeight = (await renderWin.webContents.executeJavaScript(`
      (() => {
        const el = document.querySelector('[data-receipt]')
        return el ? Math.ceil(el.getBoundingClientRect().height) + 4 : 400
      })()
    `)) as number;
    await renderWin.setContentSize(
      THERMAL_DOTS_PER_LINE,
      Math.min(Math.max(receiptHeight, 120), 3200),
    );
    await waitForLayout(renderWin);
    await waitForFonts(renderWin);

    const png = await captureReceiptPng(renderWin);
    await printEscPosRaw(png, printerName);
  } finally {
    if (!renderWin.isDestroyed()) renderWin.destroy();
    void unlink(htmlPath).catch(() => {});
    for (const { file } of ARAD_PRINT_FONTS) void unlink(join(dir, file)).catch(() => {});
  }
}

async function printHtmlDirect(
  content: ReactNode,
  pageFormat: PrintPageFormat,
  printOptions: WebContentsPrintOptions,
  useAradFont = false,
) {
  const { dir, htmlPath } = await prepareReceiptRenderFiles(content, pageFormat, useAradFont);
  const win = new BrowserWindow({ show: false });

  try {
    await win.loadURL(pathToFileURL(htmlPath).href);
    await waitForLayout(win);

    const printers = await win.webContents.getPrintersAsync();
    const printOpts = buildPrintOptions(printOptions, printers);
    await printDirect(win, printOpts);
  } finally {
    if (!win.isDestroyed()) win.destroy();
    void unlink(htmlPath).catch(() => {});
    for (const { file } of ARAD_PRINT_FONTS) void unlink(join(dir, file)).catch(() => {});
  }
}

export async function printToPdf(
  content: ReactNode,
  printOptions: WebContentsPrintOptions = {},
  options?: { useAradFont?: boolean; pageFormat?: PrintPageFormat },
) {
  const pageFormat = options?.pageFormat ?? 'thermal80';

  if (pageFormat === 'thermal80') {
    const win = new BrowserWindow({ show: false });
    let printerName: string | undefined;
    try {
      const printers = await win.webContents.getPrintersAsync();
      const printOpts = buildPrintOptions(printOptions, printers);
      const matchedName = printOpts.deviceName;
      if (matchedName) {
        const info = printers.find((p) => p.name === matchedName);
        // Windows winspool expects the Devices and Printers display name.
        printerName = process.platform === 'win32' ? info?.displayName || matchedName : matchedName;
      }
    } finally {
      win.destroy();
    }

    if (!printerName) {
      throw new ORPCError('BAD_REQUEST', {
        message:
          'چاپگر پیش‌فرض انتخاب نشده است. از تنظیمات، چاپگر حرارتی (مثلاً GAINSCHA) را با نام انتخاب و ذخیره کنید — «پیش‌فرض سیستم» برای چاپ بی‌صدا کافی نیست.',
      });
    }

    await printThermalRaster(content, printerName, options?.useAradFont ?? true);
    return;
  }

  await printHtmlDirect(content, pageFormat, printOptions, options?.useAradFont ?? false);
}
