import { describe, expect, it } from 'bun:test';

process.env.VITE_APP_NAME = `abs-test-${Date.now()}`;
const { readAutoBackupStatus, recordAutoBackupResult } = await import('./auto-backup-status');

describe('auto backup status', () => {
  it('keeps the last good time through a failure and clears the error on success', () => {
    expect(readAutoBackupStatus().lastOkAt).toBeNull();
    recordAutoBackupResult({ ok: true });
    const good = readAutoBackupStatus();
    expect(good.lastOkAt).not.toBeNull();

    recordAutoBackupResult({ ok: false, error: 'drive missing' });
    const failed = readAutoBackupStatus();
    expect(failed.lastOkAt).toBe(good.lastOkAt);
    expect(failed.lastError).toBe('drive missing');

    recordAutoBackupResult({ ok: true });
    expect(readAutoBackupStatus().lastError).toBeNull();
  });
});
