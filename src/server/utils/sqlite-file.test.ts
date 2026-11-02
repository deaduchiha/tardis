import { describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { isSqliteFile } from './sqlite-file';

describe('isSqliteFile', () => {
  it('accepts a real database and refuses other files', async () => {
    const dir = fs.mkdtempSync(join(tmpdir(), 'sqlite-file-'));
    const dbFile = join(dir, 'a.db');
    const client = createClient({ url: `file:${dbFile}` });
    await client.execute('create table t (x)');
    client.close();
    const text = join(dir, 'b.db');
    fs.writeFileSync(text, 'not a database at all');
    expect(await isSqliteFile(dbFile)).toBe(true);
    expect(await isSqliteFile(text)).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
