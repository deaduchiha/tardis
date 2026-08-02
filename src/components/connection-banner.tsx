import { useQuery } from '@tanstack/react-query'
import { cn } from '@/lib/utils'

/** Persistent banner when the host API is unreachable. */
export function ConnectionBanner() {
  const { data } = useQuery({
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

  if (!data || data.ok)
    return null

  return (
    <div
      className={cn(
        'border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-center text-xs text-destructive',
      )}
      role="status"
    >
      اتصال به سرور میزبان برقرار نیست.
      {' '}
      {data.error ? `(${data.error})` : null}
      {data.base
        ? (
            <>
              {' '}
              ·
              {' '}
              <span className="font-mono" dir="ltr">{data.base}</span>
            </>
          )
        : null}
      {' '}
      تا زمان وصل شدن، ثبت و ویرایش را انجام ندهید.
    </div>
  )
}
