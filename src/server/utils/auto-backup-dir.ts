import fs from 'node:fs';
import { dirname, join } from 'node:path';
import { getDataDir, getDbPaths } from './platform-dir';

const SUBFOLDER = 'tardis-auto-backups';
const settingFile = () => join(getDataDir(), 'auto-backup-dir.txt');

/** Remember the folder the owner picked for backups (a USB drive or network share is safest). */
export function saveAutoBackupBase(baseDir: string) {
  fs.writeFileSync(settingFile(), baseDir.trim(), 'utf8');
}

/** Where daily copies go: the picked folder, else next to the database (same disk!). */
export function resolveAutoBackupDir(): { dir: string; sameDisk: boolean } {
  try {
    const base = fs.readFileSync(settingFile(), 'utf8').trim();
    if (base) return { dir: join(base, SUBFOLDER), sameDisk: false };
  } catch {
    // not set yet
  }
  return { dir: join(dirname(getDbPaths()), 'auto-backups'), sameDisk: true };
}
