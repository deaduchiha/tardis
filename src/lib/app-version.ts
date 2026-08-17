export interface HostHealthVersions {
  serverVersion?: string
  minimumClientVersion?: string
}

/** Parse leading `major.minor.patch` digits; returns null if unusable. */
export function parseVersion(raw: string | null | undefined): [number, number, number] | null {
  if (!raw || typeof raw !== 'string')
    return null
  const match = raw.trim().match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?/)
  if (!match)
    return null
  return [
    Number(match[1]) || 0,
    Number(match[2]) || 0,
    Number(match[3]) || 0,
  ]
}

/** Negative if a < b, 0 if equal, positive if a > b. Null inputs → 0 (no update). */
export function compareVersions(a: string | null | undefined, b: string | null | undefined): number {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (!left || !right)
    return 0
  for (let i = 0; i < 3; i++) {
    const diff = left[i] - right[i]
    if (diff !== 0)
      return diff
  }
  return 0
}

export function isVersionOlder(local: string | null | undefined, other: string | null | undefined): boolean {
  return compareVersions(local, other) < 0
}

export function readHealthVersions(body: unknown): HostHealthVersions {
  if (!body || typeof body !== 'object')
    return {}
  const rec = body as Record<string, unknown>
  return {
    serverVersion: typeof rec.serverVersion === 'string' ? rec.serverVersion : undefined,
    minimumClientVersion: typeof rec.minimumClientVersion === 'string'
      ? rec.minimumClientVersion
      : undefined,
  }
}
