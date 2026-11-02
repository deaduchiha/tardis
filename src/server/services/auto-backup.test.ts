import { describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAutoBackup } from './auto-backup';

const snapshot = async (dest: string) => fs.writeFileSync(dest, 'x');

describe('runAutoBackup', () => {
  it('backs up once a day and keeps only the last 7', async () => {
    const dir = fs.mkdtempSync(join(tmpdir(), 'auto-backup-'));
    const day = 24 * 60 * 60 * 1000;
    const t0 = Date.parse('2026-01-01T10:00:00Z');

    expect(await runAutoBackup(dir, 'shop.db', snapshot, t0)).not.toBeNull();
    // Files get the fake clock's age through mtime
    const touch = (ms: number) => {
      for (const f of fs.readdirSync(dir)) fs.utimesSync(join(dir, f), ms / 1000, ms / 1000);
    };
    touch(t0);
    expect(await runAutoBackup(dir, 'shop.db', snapshot, t0 + day / 2)).toBeNull();

    for (let i = 1; i <= 9; i++) {
      await runAutoBackup(dir, 'shop.db', snapshot, t0 + i * day);
      touch(t0 + i * day);
    }
    const left = fs.readdirSync(dir).toSorted();
    expect(left.length).toBe(7);
    expect(left.at(-1)).toContain('2026-01-10');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
