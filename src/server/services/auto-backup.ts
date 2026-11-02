import fs from 'node:fs/promises';
import { join } from 'node:path';

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP = 7;

/**
 * Daily safety copy: if the newest file in `dir` is older than a day, snapshot into it,
 * then keep only the latest few. `snapshot` writes a consistent copy to the given path.
 */
export async function runAutoBackup(
  dir: string,
  dbFileName: string,
  snapshot: (dest: string) => Promise<void>,
  now = Date.now(),
): Promise<string | null> {
  await fs.mkdir(dir, { recursive: true });
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.db')).toSorted();
  const newest = files.at(-1);
  if (newest) {
    const { mtimeMs } = await fs.stat(join(dir, newest));
    if (now - mtimeMs < DAY_MS) return null;
  }

  const stamp = new Date(now).toISOString().replaceAll(':', '-').replace(/\..+$/, '');
  const dest = join(dir, `${stamp}-${dbFileName}`);
  await snapshot(dest);

  // Names start with the timestamp, so sorting by name sorts by age
  const all = [...files, `${stamp}-${dbFileName}`].toSorted();
  await Promise.all(all.slice(0, -KEEP).map((f) => fs.rm(join(dir, f), { force: true })));
  return dest;
}
