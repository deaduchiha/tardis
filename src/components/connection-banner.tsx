import type { AppUpdateStatus } from '@/server/api/client'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { isVersionOlder, readHealthVersions } from '@/lib/app-version'
import { cn } from '@/lib/utils'

/** Persistent banner when the host API is unreachable, or a newer host build is available. */
export function ConnectionBanner() {
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null)

  const { data: health } = useQuery({
    queryKey: ['host-health'],
    queryFn: async () => {
      if (!window.electronAPI?.testHostHealth)
        return { ok: true as const }
      return window.electronAPI.testHostHealth()
    },
    refetchInterval: 8_000,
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
