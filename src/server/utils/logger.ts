import fs from 'node:fs';
import path from 'node:path';
import { rotateIfBig } from './log-rotate';
import { getDbPaths } from './platform-dir';

let cachedLogFilePath: string | undefined;

export function getLogFilePath() {
  if (cachedLogFilePath) return cachedLogFilePath;

  const dbPath = getDbPaths();
  const dir = path.dirname(dbPath);
  cachedLogFilePath = path.join(dir, 'app.log');
  rotateIfBig(cachedLogFilePath);
  return cachedLogFilePath;
}

/** Return the last `maxLines` of app.log (empty string if missing). */
export function readLogTail(maxLines = 200): { path: string; content: string; lineCount: number } {
  const logPath = getLogFilePath();
  try {
    if (!fs.existsSync(logPath)) return { path: logPath, content: '', lineCount: 0 };

    const raw = fs.readFileSync(logPath, 'utf8');
    const lines = raw.split(/\r?\n/);
    // Drop trailing empty line from final newline
    if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

    const slice = lines.slice(-Math.max(1, maxLines));
    return {
      path: logPath,
      content: slice.join('\n'),
      lineCount: slice.length,
    };
  } catch {
    return { path: logPath, content: '', lineCount: 0 };
  }
}

function formatLine(level: string, parts: unknown[]) {
  const ts = new Date().toISOString();
  const message = parts
    .map((p) => {
      if (p instanceof Error) return `${p.name}: ${p.message}`;
      if (typeof p === 'string') return p;
      try {
        return JSON.stringify(p);
      } catch {
        return String(p);
      }
    })
    .join(' ');

  return `[${ts}] [${level}] ${message}\n`;
}

export function logInfo(...parts: unknown[]) {
  const line = formatLine('INFO', parts);
  try {
    fs.appendFileSync(getLogFilePath(), line, 'utf8');
  } catch {
    // ignore file I/O errors; still log to console
  }
  // Always mirror to console for dev

  console.warn(...parts);
}

export function logError(...parts: unknown[]) {
  const line = formatLine('ERROR', parts);
  try {
    fs.appendFileSync(getLogFilePath(), line, 'utf8');
  } catch {
    // ignore file I/O errors; still log to console
  }

  console.error(...parts);
}
