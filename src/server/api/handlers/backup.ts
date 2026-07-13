import fs from 'node:fs/promises'
import { basename, join } from 'node:path'
import { ORPCError } from '@orpc/server'
import { dialog } from 'electron'
import z from 'zod'
import { requirePermission } from '@/server/api/middleware'
import { logError, logInfo } from '@/server/utils/logger'
import { getDbPaths } from '@/server/utils/platform-dir'

function formatTimestamp() {
  const now = new Date()
  const pad = (value: number) => value.toString().padStart(2, '0')

  const year = now.getFullYear()
  const month = pad(now.getMonth() + 1)
  const day = pad(now.getDate())
  const hour = pad(now.getHours())
  const minute = pad(now.getMinutes())
  const second = pad(now.getSeconds())

  return `${year}-${month}-${day}_${hour}-${minute}-${second}`
}

const pickBackupDirectory = requirePermission('api:backup')
  .handler(async () => {
    try {
      const result = await dialog.showOpenDialog({
        title: 'انتخاب پوشه برای ذخیره پشتیبان‌ها',
        properties: ['openDirectory', 'createDirectory'],
      })

      if (result.canceled || !result.filePaths[0]) {
        return {
          success: false as const,
          canceled: true as const,
        }
      }

      const baseDir = result.filePaths[0]!

      return {
        success: true as const,
        canceled: false as const,
        baseDir,
      }
    }
    catch (err) {
      logError('Pick backup directory failed', err)
      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: 'انتخاب پوشهٔ پشتیبان‌گیری با خطا مواجه شد',
      })
    }
  })

const backupDatabase = requirePermission('api:backup')
  .input(z.object({
    baseDir: z.string().min(1),
  }))
  .handler(async ({ input }) => {
    const dbPath = getDbPaths()

    try {
      const timestamp = formatTimestamp()
      const backupDirName = `stock-store-backup-${timestamp}`
      const backupDir = join(input.baseDir, backupDirName)

      await fs.mkdir(backupDir, { recursive: true })

      const dbFileName = basename(dbPath)
      const backupFile = join(backupDir, dbFileName)

      await fs.copyFile(dbPath, backupFile)

      logInfo('Database backup created', {
        dbPath,
        backupFile,
      })

      return {
        success: true as const,
        canceled: false as const,
        backupDir,
        backupFile,
      }
    }
    catch (err) {
      logError('Database backup failed', err)
      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: 'ساخت پشتیبان دیتابیس با خطا مواجه شد',
      })
    }
  })

const restoreDatabase = requirePermission('api:backup')
  .handler(async () => {
    const dbPath = getDbPaths()

    try {
      const result = await dialog.showOpenDialog({
        title: 'انتخاب فایل پشتیبان دیتابیس',
        properties: ['openFile'],
        filters: [
          { name: 'SQLite / libSQL database', extensions: ['db'] },
          { name: 'All files', extensions: ['*'] },
        ],
      })

      if (result.canceled || !result.filePaths[0]) {
        return {
          success: false as const,
          canceled: true as const,
        }
      }

      const sourcePath = result.filePaths[0]!

      if (sourcePath === dbPath) {
        throw new ORPCError('BAD_REQUEST', {
          message: 'نمی‌توانید همان فایل دیتابیس جاری را به‌عنوان پشتیبان انتخاب کنید.',
        })
      }

      await fs.copyFile(sourcePath, dbPath)

      logInfo('Database restored from backup', {
        dbPath,
        sourcePath,
      })

      return {
        success: true as const,
        canceled: false as const,
      }
    }
    catch (err) {
      logError('Restore database from backup failed', err)

      if (err instanceof ORPCError)
        throw err

      throw new ORPCError('INTERNAL_SERVER_ERROR', {
        message: 'بازیابی پشتیبان دیتابیس با خطا مواجه شد',
      })
    }
  })

export default {
  pickBackupDirectory,
  backupDatabase,
  restoreDatabase,
}
