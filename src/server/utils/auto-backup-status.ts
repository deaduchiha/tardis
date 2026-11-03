import fs from 'node:fs';
import { join } from 'node:path';
import { getDataDir } from './platform-dir';

export interface AutoBackupStatus {
  lastOkAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}

const EMPTY: AutoBackupStatus = { lastOkAt: null, lastError: null, lastErrorAt: null };
const statusFile = () => join(getDataDir(), 'auto-backup-status.json');

export function readAutoBackupStatus(): AutoBackupStatus {
  try {
    return { ...EMPTY, ...JSON.parse(fs.readFileSync(statusFile(), 'utf8')) };
  } catch {
    return EMPTY;
  }
}

/** Record how the last daily copy went, so the settings page can warn when copies stop. */
export function recordAutoBackupResult(result: { ok: true } | { ok: false; error: string }) {
  const prev = readAutoBackupStatus();
  const now = new Date().toISOString();
  const next: AutoBackupStatus = result.ok
    ? { lastOkAt: now, lastError: null, lastErrorAt: null }
    : { ...prev, lastError: result.error, lastErrorAt: now };
  try {
    fs.writeFileSync(statusFile(), JSON.stringify(next), 'utf8');
  } catch {
    // status is advisory; never block startup
  }
}
