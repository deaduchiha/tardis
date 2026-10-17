import type { BrowserWindow, MessageBoxOptions } from 'electron';
import type { AppUpdateStatus } from '../shared/update-types';
import { app, dialog, ipcMain } from 'electron';
import electronUpdater from 'electron-updater';
import { logError, logInfo } from '@/server/utils/logger';
import {
  getGithubUpdateAuthState,
  resolveGithubUpdateToken,
  saveGithubUpdateToken,
} from './update-auth';

const { autoUpdater } = electronUpdater;

const GITHUB_OWNER = 'deaduchiha';
const GITHUB_REPO = 'tardis';

export type { AppUpdateStatus };

let currentStatus: AppUpdateStatus = { status: 'idle' };
let getMainWindow: (() => BrowserWindow | null) | null = null;
let restartPromptOpen = false;
let ipcRegistered = false;

function isUpdaterEnabled() {
  return app.isPackaged;
}

function emitStatus(next: AppUpdateStatus) {
  currentStatus = next;
  const win = getMainWindow?.();
  win?.webContents.send('app-update:status', next);
}

function formatError(err: unknown) {
  if (err instanceof Error) return err.message;
  return String(err);
}

async function showUpdateDialog(options: MessageBoxOptions) {
  const win = getMainWindow?.();
  return win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
}

async function promptInstall(version: string) {
  if (restartPromptOpen) return;
  restartPromptOpen = true;
  try {
    const result = await showUpdateDialog({
      type: 'info',
      title: 'به‌روزرسانی آماده است',
      message: `نسخه ${version} دانلود شد.`,
      detail: 'برای نصب به‌روزرسانی، برنامه باید یک‌بار ری‌استارت شود.',
      buttons: ['الان ری‌استارت', 'بعداً'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (result.response === 0) autoUpdater.quitAndInstall(false, true);
  } finally {
    restartPromptOpen = false;
  }
}

async function checkForUpdates(manual: boolean) {
  if (!isUpdaterEnabled()) {
    const next: AppUpdateStatus = {
      status: 'disabled',
      reason: 'به‌روزرسانی خودکار فقط در نسخه نصب‌شده فعال است.',
    };
    emitStatus(next);
    return next;
  }

  if (!configurePrivateGithubFeed()) {
    const next: AppUpdateStatus = {
      status: 'error',
      message:
        'برای مخزن خصوصی GitHub باید توکن به‌روزرسانی تنظیم شود (متغیر محیطی TARDIS_GH_UPDATE_TOKEN یا تنظیمات sudo).',
    };
    emitStatus(next);
    if (manual) {
      await showUpdateDialog({
        type: 'warning',
        title: 'توکن به‌روزرسانی',
        message: 'برنامه نمی‌تواند نسخه جدید را از GitHub خصوصی بخواند.',
        detail:
          'یک Personal Access Token با دسترسی فقط خواندن Releases بسازید و در تنظیمات sudo ذخیره کنید، یا روی PC متغیر TARDIS_GH_UPDATE_TOKEN را تنظیم کنید.',
        buttons: ['باشه'],
        noLink: true,
      });
    }
    return next;
  }

  emitStatus({ status: 'checking' });
  try {
    const result = await autoUpdater.checkForUpdates();
    if (!result) {
      const next: AppUpdateStatus = {
        status: 'error',
        message: 'بررسی به‌روزرسانی ناموفق بود.',
      };
      emitStatus(next);
      return next;
    }
    return currentStatus;
  } catch (err) {
    const message = formatError(err);
    logError('Auto-update check failed', message);
    const next: AppUpdateStatus = { status: 'error', message };
    emitStatus(next);
    if (manual) {
      await showUpdateDialog({
        type: 'error',
        title: 'خطا در به‌روزرسانی',
        message: 'بررسی نسخه جدید ناموفق بود.',
        detail: message,
        buttons: ['باشه'],
        noLink: true,
      });
    }
    return next;
  }
}

function configurePrivateGithubFeed() {
  const token = resolveGithubUpdateToken();
  if (!token) {
    logInfo('Auto-update: no GitHub token (private repo)', getGithubUpdateAuthState());
    return false;
  }

  autoUpdater.setFeedURL({
    provider: 'github',
    owner: GITHUB_OWNER,
    repo: GITHUB_REPO,
    private: true,
    token,
  });
  return true;
}

function registerIpc() {
  if (ipcRegistered) return;
  ipcRegistered = true;

  ipcMain.handle('app-update:get-status', () => currentStatus);
  ipcMain.handle('app-update:get-auth-state', () => getGithubUpdateAuthState());
  ipcMain.handle('app-update:set-github-token', (_event, token: string | null) => {
    const state = saveGithubUpdateToken(token);
    configurePrivateGithubFeed();
    return state;
  });
  ipcMain.handle('app-update:check', () => checkForUpdates(true));
  ipcMain.handle('app-update:install', () => {
    if (currentStatus.status !== 'downloaded')
      return { ok: false as const, error: 'به‌روزرسانی هنوز دانلود نشده است.' };
    autoUpdater.quitAndInstall(false, true);
    return { ok: true as const };
  });
}

/** Wire electron-updater for packaged builds. No-ops in development. */
export function setupAutoUpdater(getWindow: () => BrowserWindow | null) {
  getMainWindow = getWindow;
  registerIpc();

  if (!isUpdaterEnabled()) {
    emitStatus({
      status: 'disabled',
      reason: 'به‌روزرسانی خودکار فقط در نسخه نصب‌شده فعال است.',
    });
    logInfo('Auto-updater skipped (not packaged)');
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  const auth = getGithubUpdateAuthState();
  if (!auth.configured) {
    emitStatus({
      status: 'disabled',
      reason: 'مخزن GitHub خصوصی است — توکن به‌روزرسانی تنظیم نشده است.',
    });
    logInfo('Auto-updater waiting for GitHub token', auth);
  }

  autoUpdater.on('checking-for-update', () => {
    emitStatus({ status: 'checking' });
  });

  autoUpdater.on('update-available', (info) => {
    logInfo('Update available', { version: info.version });
    emitStatus({ status: 'available', version: info.version });
  });

  autoUpdater.on('update-not-available', (info) => {
    logInfo('No update available', { version: info.version });
    emitStatus({ status: 'not-available', version: info.version });
  });

  autoUpdater.on('download-progress', (progress) => {
    const version =
      currentStatus.status === 'available' || currentStatus.status === 'downloading'
        ? currentStatus.version
        : undefined;
    emitStatus({
      status: 'downloading',
      percent: Math.round(progress.percent),
      version,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    logInfo('Update downloaded', { version: info.version });
    emitStatus({ status: 'downloaded', version: info.version });
    void promptInstall(info.version);
  });

  autoUpdater.on('error', (err) => {
    const message = formatError(err);
    logError('Auto-updater error', message);
    emitStatus({ status: 'error', message });
  });

  // Delay so the window is up before network/update UI work starts
  setTimeout(() => {
    if (resolveGithubUpdateToken()) void checkForUpdates(false);
  }, 8_000);
}
