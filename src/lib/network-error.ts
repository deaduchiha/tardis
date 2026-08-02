/**
 * Persian-friendly messages for Chromium / Node network failures
 * (e.g. "Failed to fetch", ECONNREFUSED) when talking to the LAN host.
 */
export function isLikelyNetworkError(error: unknown): boolean {
  if (!error)
    return false
  const message = error instanceof Error ? error.message : String(error)
  const lower = message.toLowerCase()
  return (
    lower.includes('failed to fetch')
    || lower.includes('networkerror')
    || lower.includes('network request failed')
    || lower.includes('load failed')
    || lower.includes('econnrefused')
    || lower.includes('enotfound')
    || lower.includes('etimedout')
    || lower.includes('ehostunreach')
    || lower.includes('enetunreach')
    || lower.includes('socket hang up')
    || lower.includes('fetch failed')
  )
}

export function formatNetworkError(
  error: unknown,
  apiBaseUrl?: string | null,
): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  const base = apiBaseUrl?.trim() || null

  if (!isLikelyNetworkError(error) && !raw.includes('آدرس میزبان')) {
    return raw || 'خطای ناشناخته'
  }

  const parts = [
    'اتصال به سرور میزبان برقرار نشد.',
  ]

  if (base)
    parts.push(`آدرس فعلی: ${base}`)
  else
    parts.push('آدرس میزبان تنظیم نشده است.')

  parts.push(
    'آدرس را در تنظیمات → برند و شبکه بررسی کنید، فایروال ویندوز روی میزبان باید پورت را باز کند، و هر دو سیستم روی یک شبکه Wi‑Fi بدون جداسازی کلاینت باشند.',
  )

  if (raw && !isLikelyNetworkError(error))
    parts.push(`(${raw})`)
  else if (raw && raw.toLowerCase() !== 'failed to fetch')
    parts.push(`(${raw})`)

  return parts.join(' ')
}

export async function logClientNetworkError(payload: {
  message: string
  apiBaseUrl?: string | null
  context?: string
}) {
  try {
    await window.electronAPI?.logClientError?.({
      message: payload.message,
      apiBaseUrl: payload.apiBaseUrl ?? undefined,
      context: payload.context,
    })
  }
  catch {
    // ignore IPC failures
  }
}
