import { prepareSmsRestore } from '@/server/services/sms-host';
import fs from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { createClient } from '@libsql/client';
import { ORPCError } from '@orpc/server';
import { app, dialog } from 'electron';
import z from 'zod';
import { requirePermission } from '@/server/api/middleware';
import { db } from '@/server/db';
import { logError, logInfo } from '@/server/utils/logger';
import { readAutoBackupStatus } from '@/server/utils/auto-backup-status';
import { resolveAutoBackupDir, saveAutoBackupBase } from '@/server/utils/auto-backup-dir';
import { isSqliteFile } from '@/server/utils/sqlite-file';
import { getDbPaths } from '@/server/utils/platform-dir';

function formatTimestamp() {
  const now = new Date();
  const pad = (value: number) => value.toString().padStart(2, '0');

  const year = now.getFullYear();
  const month = pad(now.getMonth() + 1);
  const day = pad(now.getDate());
  const hour = pad(now.getHours());
  const minute = pad(now.getMinutes());
  const second = pad(now.getSeconds());

  return `${year}-${month}-${day}_${hour}-${minute}-${second}`;
}

/** Safe snapshot via SQLite VACUUM INTO (does not copy a live file naively). */
export async function vacuumInto(destFile: string) {
  const dbPath = getDbPaths();
  const client = createClient({ url: `file:${dbPath}` });
  try {
    // VACUUM INTO requires an absolute path string literal
    const escaped = destFile.replaceAll("'", "''");
    await client.execute(`VACUUM INTO '${escaped}'`);
    try {
      await clearShopSyncFromCopy(destFile);
    } catch (error) {
      await fs.rm(destFile, { force: true });
      throw error;
    }
  } finally {
    client.close();
  }
}

/** A copied database must not restore legacy credentials or replay a pending upload. */
async function clearShopSyncFromCopy(path: string) {
  const copy = createClient({ url: `file:${path}` });
  try {
    const tables = await copy.execute(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'app_settings'",
    );
    if (!tables.rows.length) return;
    await copy.execute('PRAGMA secure_delete = ON');
    await copy.execute("DELETE FROM app_settings WHERE key IN ('shopSync', 'shopSyncDelivery')");
  } finally {
    copy.close();
  }
}

function relaunchSoon() {
  setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 800);
}

const autoBackupStatus = requirePermission('api:backup').handler(async () => {
  const { dir, sameDisk } = resolveAutoBackupDir();
  const status = readAutoBackupStatus();
  const daysSinceOk = status.lastOkAt
    ? Math.floor((Date.now() - new Date(status.lastOkAt).getTime()) / 86_400_000)
    : null;
  return { ...status, daysSinceOk, dir, sameDisk };
});

const pickBackupDirectory = requirePermission('api:backup').handler(async () => {
  try {
    const result = await dialog.showOpenDialog({
      title: 'انتخاب پوشه برای ذخیره پشتیبان‌ها',
      properties: ['openDirectory', 'createDirectory'],
    });

    if (result.canceled || !result.filePaths[0]) {
      return {
        success: false as const,
        canceled: true as const,
      };
    }

    const baseDir = result.filePaths[0]!;
    // The daily automatic copies go to the same folder the owner chose here
    saveAutoBackupBase(baseDir);

    return {
      success: true as const,
      canceled: false as const,
      baseDir,
    };
  } catch (err) {
    logError('Pick backup directory failed', err);
    throw new ORPCError('INTERNAL_SERVER_ERROR', {
      message: 'انتخاب پوشهٔ پشتیبان‌گیری با خطا مواجه شد',
    });
  }
});

const backupDatabase = requirePermission('api:backup')
  .input(
    z.object({
      baseDir: z.string().min(1),
    }),
  )
  .handler(async ({ input }) => {
    const dbPath = getDbPaths();

    try {
      const timestamp = formatTimestamp();
      const backupDirName = `tardis-backup-${timestamp}`;
      const backupDir = join(input.baseDir, backupDirName);

      await fs.mkdir(backupDir, { recursive: true });

      const dbFileName = basename(dbPath);
      const backupFile = join(backupDir, dbFileName);

      await vacuumInto(backupFile);

      logInfo('Database backup created (VACUUM INTO)', {
        dbPath,
        backupFile,
      });

      return {
        success: true as const,
        canceled: false as const,
        backupDir,
        backupFile,
      };
    } catch (err) {
      logError('Database backup failed', err);
      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: 'ساخت پشتیبان دیتابیس با خطا مواجه شد',
      });
    }
  });

const restoreDatabase = requirePermission('api:backup:restore').handler(async () => {
  const dbPath = getDbPaths();

  try {
    const result = await dialog.showOpenDialog({
      title: 'انتخاب فایل پشتیبان دیتابیس',
      properties: ['openFile'],
      filters: [
        { name: 'SQLite / libSQL database', extensions: ['db'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });

    if (result.canceled || !result.filePaths[0]) {
      return {
        success: false as const,
        canceled: true as const,
      };
    }

    const sourcePath = result.filePaths[0]!;

    if (sourcePath === dbPath) {
      throw new ORPCError('BAD_REQUEST', {
        message: 'نمی‌توانید همان فایل دیتابیس جاری را به‌عنوان پشتیبان انتخاب کنید.',
      });
    }

    // Preserve current DB as rollback copy before overwrite
    const rollbackDir = join(dirname(dbPath), 'rollback');
    await fs.mkdir(rollbackDir, { recursive: true });
    const rollbackFile = join(rollbackDir, `pre-restore-${formatTimestamp()}.db`);
    await vacuumInto(rollbackFile);

    if (!(await isSqliteFile(sourcePath))) {
      throw new ORPCError('BAD_REQUEST', { message: 'فایل انتخاب‌شده یک دیتابیس معتبر نیست.' });
    }

    // Copy aside first, then swap: a failed copy never touches the live database
    const staged = `${dbPath}.restore`;
    await fs.copyFile(sourcePath, staged);
    try {
      await clearShopSyncFromCopy(staged);
      await prepareSmsRestore();
    } catch (error) {
      await fs.rm(staged, { force: true });
      throw error;
    }
    // Close the live connection and drop its WAL files, or they would replay over the restored data
    db.$client.close();
    try {
      await Promise.all([
        fs.rm(`${dbPath}-wal`, { force: true }),
        fs.rm(`${dbPath}-shm`, { force: true }),
      ]);
      await fs.rename(staged, dbPath);
    } catch (err) {
      // The connection is already closed, so restart to reopen the untouched database
      relaunchSoon();
      throw err;
    }

    // Reopen on the restored file after this response is sent
    relaunchSoon();

    logInfo('Database restored from backup', {
      dbPath,
      sourcePath,
      rollbackFile,
    });

    return {
      success: true as const,
      canceled: false as const,
      rollbackFile,
    };
  } catch (err) {
    logError('Restore database from backup failed', err);

    if (err instanceof ORPCError) throw err;

    throw new ORPCError('INTERNAL_SERVER_ERROR', {
      message: 'بازیابی پشتیبان دیتابیس با خطا مواجه شد',
    });
  }
});

export default {
  autoBackupStatus,
  pickBackupDirectory,
  backupDatabase,
  restoreDatabase,
};
