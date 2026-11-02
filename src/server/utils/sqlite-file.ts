import fs from 'node:fs/promises';

/** True when the file starts with the SQLite header; restoring anything else would brick the app. */
export async function isSqliteFile(path: string) {
  const header = Buffer.alloc(16);
  const fd = await fs.open(path, 'r');
  try {
    await fd.read(header, 0, 16, 0);
  } finally {
    await fd.close();
  }
  return header.toString('latin1') === 'SQLite format 3\0';
}
