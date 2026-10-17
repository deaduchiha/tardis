import type { AppUpdateStatus } from '@/server/api/client'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { isVersionOlder, readHealthVersions } from '@/lib/app-version'
import { cn } from '@/lib/utils'
import { queryClient } from '@/query-client'
import { clearApiBaseUrlCache } from '@/server/api/client'

/** Retry delays while the host is unreachable (Wi‑Fi drop, IP change, host asleep). */
const RETRY_BACKOFF_MS = [2_000, 5_000, 15_000, 30_000]
const HEALTHY_POLL_MS = 8_000

async function checkHostWithReconnect() {
  const api = window.electronAPI
  if (!api?.testHostHealth)
    return { ok: true as const }
  const health = await api.testHostHealth()
  if (health.ok)
    return health

  // Host may have a new IP — search the network and re-check
  const reconnect = await api.reconnectHost?.().catch(() => null)
  if (!reconnect?.ok)
    return health
  clearApiBaseUrlCache()
  const retried = await api.testHostHealth()
  if (retried.ok)
    void queryClient.invalidateQueries({ predicate: q => q.queryKey[0] !== 'host-health' })
  return retried
}

/** Persistent banner when the host API is unreachable, or a newer host build is available. */
export function ConnectionBanner() {
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null)

  const failuresRef = useRef(0)
  const { data: health, refetch, isFetching } = useQuery({
    queryKey: ['host-health'],
    queryFn: async () => {
      const result = await checkHostWithReconnect()
      failuresRef.current = result.ok ? 0 : failuresRef.current + 1
      return result
    },
    refetchInterval: () => failuresRef.current === 0
      ? HEALTHY_POLL_MS
      : RETRY_BACKOFF_MS[Math.min(failuresRef.current - 1, RETRY_BACKOFF_MS.length - 1)],
    refetchOnWindowFocus: true,
    retry: false,
  })

  const { data: localVersion } = useQuery({
    queryKey: ['app-version'],
    queryFn: async () => {
      if (!window.electronAPI?.getAppVersion)
        return null
      return window.electronAPI.getAppVersion()
    },
    staleTime: Infinity,
    retry: false,
  })

  useEffect(() => {
    if (!window.electronAPI?.getUpdateStatus)
      return
    void window.electronAPI.getUpdateStatus().then(setUpdateStatus)
    return window.electronAPI.onUpdateStatus?.(setUpdateStatus)
  }, [])

  if (updateStatus?.status === 'downloaded') {
    return (
      <div
        className={cn(
          'border-b border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-center text-xs text-emerald-900 dark:text-emerald-200',
        )}
        role="status"
      >
        نسخه
        {' '}
        <span className="font-mono" dir="ltr">{updateStatus.version}</span>
        {' '}
        دانلود شد و آماده نصب است.
        {' '}
        <button
          type="button"
          className="underline underline-offset-2"
          onClick={() => {
            void window.electronAPI?.installUpdate()
          }}
        >
          ری‌استارت و نصب
        </button>
      </div>
    )
  }

  if (updateStatus?.status === 'downloading') {
    return (
      <div
        className={cn(
          'border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-900 dark:text-amber-200',
        )}
        role="status"
      >
        در حال دانلود به‌روزرسانی
        {updateStatus.version
          ? (
              <>
                {' '}
                <span className="font-mono" dir="ltr">{updateStatus.version}</span>
              </>
            )
          : null}
        …
        {' '}
        <span className="font-mono" dir="ltr">
          {updateStatus.percent}
          %
        </span>
      </div>
    )
  }

  if (health && !health.ok) {
    return (
      <div
        className={cn(
          'border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-center text-xs text-destructive',
        )}
        role="status"
      >
        اتصال به سرور میزبان برقرار نیست.
        {' '}
        {health.error ? `(${health.error})` : null}
        {health.base
          ? (
              <>
                {' '}
                ·
                {' '}
                <span className="font-mono" dir="ltr">{health.base}</span>
              </>
            )
          : null}
        {' '}
        تا زمان وصل شدن، ثبت و ویرایش را انجام ندهید.
        {' '}
        <button
          type="button"
          className="underline underline-offset-2 disabled:opacity-60"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          {isFetching ? 'در حال جستجوی میزبان…' : 'جستجوی دوباره میزبان'}
        </button>
      </div>
    )
  }

  if (!health?.ok || !localVersion)
    return null

  const { serverVersion, minimumClientVersion } = readHealthVersions(health.body)
  const belowMinimum = isVersionOlder(localVersion, minimumClientVersion)
  const hostNewer = isVersionOlder(localVersion, serverVersion)

  if (!belowMinimum && !hostNewer)
    return null

  return (
    <div
      className={cn(
        'border-b px-4 py-2 text-center text-xs',
        belowMinimum
          ? 'border-destructive/40 bg-destructive/10 text-destructive'
          : 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200',
      )}
      role="status"
    >
      {belowMinimum
        ? 'این نسخه از برنامه قدیمی است و باید به‌روزرسانی شود.'
        : 'نسخه جدید برنامه روی میزبان نصب شده است. لطفاً این سیستم را به‌روزرسانی کنید.'}
      {' '}
      <span className="font-mono" dir="ltr">
        {localVersion}
        {' → '}
        {serverVersion ?? minimumClientVersion}
      </span>
    </div>
  )
}
