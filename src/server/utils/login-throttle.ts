const MAX_FAILURES = 5;
const LOCK_MS = 60_000;

interface Entry {
  failures: number;
  lockedUntil: number;
}

// shortcut: per-process memory, entries dropped on success or after the lock; fine for one host process
const attempts = new Map<string, Entry>();

export const throttleKey = (username: string, remote = 'unknown') =>
  `${username.toLowerCase()}|${remote}`;

/** Seconds left on the lock, or 0 when login may be tried. */
export function lockedSeconds(key: string, now = Date.now()): number {
  const entry = attempts.get(key);
  if (!entry || entry.lockedUntil <= now) return 0;
  return Math.ceil((entry.lockedUntil - now) / 1000);
}

export function recordFailure(key: string, now = Date.now()) {
  const prev = attempts.get(key);
  // A finished lock starts a fresh count
  const failures =
    prev && prev.lockedUntil > 0 && prev.lockedUntil <= now ? 1 : (prev?.failures ?? 0) + 1;
  attempts.set(key, {
    failures,
    lockedUntil: failures >= MAX_FAILURES ? now + LOCK_MS : 0,
  });
}

export function clearFailures(key: string) {
  attempts.delete(key);
}
