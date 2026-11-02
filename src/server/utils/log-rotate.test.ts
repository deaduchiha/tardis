import { describe, expect, it } from 'bun:test';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rotateIfBig } from './log-rotate';

describe('rotateIfBig', () => {
  it('moves a big log aside and leaves a small one', () => {
    const dir = fs.mkdtempSync(join(tmpdir(), 'log-'));
    const file = join(dir, 'app.log');
    fs.writeFileSync(file, 'x'.repeat(100));
    rotateIfBig(file, 1000);
    expect(fs.existsSync(file)).toBe(true);
    rotateIfBig(file, 50);
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.existsSync(`${file}.1`)).toBe(true);
    rotateIfBig(join(dir, 'missing.log'), 1);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
