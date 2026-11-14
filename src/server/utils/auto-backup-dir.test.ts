import { afterAll, describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = fs.mkdtempSync(join(tmpdir(), 'abd-'));
process.env.VITE_APP_NAME = `abd-test-${Date.now()}`;
const { resolveAutoBackupDir, saveAutoBackupBase } = await import('./auto-backup-dir');
const { getDataDir } = await import('./platform-dir');

// The app name above makes a real app-data folder; leave nothing behind
afterAll(() => {
  fs.rmSync(getDataDir(), { recursive: true, force: true });
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('auto backup folder', () => {
  it('falls back to the database disk, then follows the picked folder', () => {
    expect(resolveAutoBackupDir().sameDisk).toBe(true);
    saveAutoBackupBase(dir);
    const picked = resolveAutoBackupDir();
    expect(picked.sameDisk).toBe(false);
    expect(picked.dir).toBe(join(dir, 'tardis-auto-backups'));
  });
});
