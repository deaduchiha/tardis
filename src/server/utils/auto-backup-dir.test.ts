import { describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = fs.mkdtempSync(join(tmpdir(), 'abd-'));
process.env.VITE_APP_NAME = `abd-test-${Date.now()}`;
const { resolveAutoBackupDir, saveAutoBackupBase } = await import('./auto-backup-dir');

describe('auto backup folder', () => {
  it('falls back to the database disk, then follows the picked folder', () => {
    expect(resolveAutoBackupDir().sameDisk).toBe(true);
    saveAutoBackupBase(dir);
    const picked = resolveAutoBackupDir();
    expect(picked.sameDisk).toBe(false);
    expect(picked.dir).toBe(join(dir, 'tardis-auto-backups'));
  });
});
