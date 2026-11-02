import fs from 'node:fs';

const MAX_LOG_BYTES = 5 * 1024 * 1024;

/** Once per start: a log over 5 MB becomes app.log.1 (replacing the previous one). */
export function rotateIfBig(file: string, maxBytes = MAX_LOG_BYTES) {
  try {
    if (fs.statSync(file).size > maxBytes) fs.renameSync(file, `${file}.1`);
  } catch {
    // no log yet
  }
}
