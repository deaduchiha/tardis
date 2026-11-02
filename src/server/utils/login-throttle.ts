const MAX_FAILURES = 5;
const WINDOW_MS = 60_000;

interface Entry {
  failures: number;
  /** Failures count within this window; also the lock end once failures reach the max. */
  expiresAt: number;
}

// shortcut: per-process memory, fine for one host process; entries expire after the window
const attempts = new Map<string, Entry>();

export const throttleKey = (username: string, remote = 'unknown') =>
  `${username.toLowerCase()}|${remote}`;

/** Seconds left on the lock, or 0 when login may be tried. */
export function lockedSeconds(key: string, now = Date.now()): number {
  const entry = attempts.get(key);
  if (!entry || entry.expiresAt <= now || entry.failures < MAX_FAILURES) return 0;
  return Math.ceil((entry.expiresAt - now) / 1000);
}

export function recordFailure(key: string, now = Date.now()) {
  for (const [k, e] of attempts) if (e.expiresAt <= now) attempts.delete(k);
  const failures = (attempts.get(key)?.failures ?? 0) + 1;
  attempts.set(key, { failures, expiresAt: now + WINDOW_MS });
}

export function clearFailures(key: string) {
  attempts.delete(key);
}

export const throttleSize = () => attempts.size;
