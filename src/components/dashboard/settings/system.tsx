import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { useBranding } from '@/hooks/use-branding'
import { usePermission } from '@/hooks/use-permission'
import { clearApiBaseUrlCache } from '@/server/api/client'

function SystemSettings() {
  const canMode = usePermission('api:system:mode')
  const canConnection = usePermission('api:system:connection')
  const queryClient = useQueryClient()
  const branding = useBranding()

  const { data: config, refetch } = useQuery({
    queryKey: ['app-config'],
    queryFn: async () => {
      if (!window.electronAPI?.getAppConfig)
        throw new Error('Electron API unavailable')
      return window.electronAPI.getAppConfig()
    },
  })

  const [hostUrl, setHostUrl] = useState('')
  const [hostPort, setHostPort] = useState('4317')
  const [displayName, setDisplayName] = useState('')
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    if (config?.displayName)
      setDisplayName(config.displayName)
    if (config?.hostPort)
      setHostPort(String(config.hostPort))
  }, [config?.displayName, config?.hostPort])

  const saveMutation = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      if (!window.electronAPI?.setAppConfig)
        throw new Error('Electron API unavailable')
      return window.electronAPI.setAppConfig(patch)
    },
    onSuccess() {
      clearApiBaseUrlCache()
      queryClient.invalidateQueries({ queryKey: ['app-config'] })
      queryClient.invalidateQueries({ queryKey: ['app-branding'] })
      refetch()
      branding.refetch()
      toast.success('تنظیمات ذخیره شد. برای برخی تغییرات (حالت شبکه) برنامه را یک‌بار ری‌استارت کنید.')
    },
    onError(err: { message?: string }) {
      toast.error(err.message ?? 'خطا در ذخیره تنظیمات')
    },
  })

  if (!canMode && !canConnection)
    return null

  const mode = config?.mode ?? 'host'
  const currentUrl = hostUrl || config?.hostUrl || ''
  const currentPort = hostPort || String(config?.hostPort ?? 4317)
  const nameValue = displayName || config?.displayName || branding.displayName

  const handleTest = async () => {
    setTesting(true)
    try {
      const url = mode === 'client'
        ? currentUrl
        : `http://127.0.0.1:${currentPort}`
      const result = await window.electronAPI?.testHostHealth(url)
      if (result?.ok) {
        toast.success('اتصال به سرور موفق بود')
        if (mode === 'client' && currentUrl.trim()) {
          saveMutation.mutate({
            hostUrl: currentUrl.trim().replace(/\/+$/, ''),
            lastVerifiedAt: new Date().toISOString(),
          })
        }
      }
      else {
        toast.error(result?.error ?? 'اتصال ناموفق بود')
      }
    }
    finally {
      setTesting(false)
    }
  }

  const handlePickLogo = async () => {
    const result = await window.electronAPI?.pickLogo()
    if (!result || ('canceled' in result && result.canceled))
      return
    queryClient.invalidateQueries({ queryKey: ['app-config'] })
    queryClient.invalidateQueries({ queryKey: ['app-branding'] })
    branding.refetch()
    toast.success('لوگو ذخیره شد')
  }

  const handleClearLogo = async () => {
    await window.electronAPI?.clearLogo()
    queryClient.invalidateQueries({ queryKey: ['app-config'] })
    queryClient.invalidateQueries({ queryKey: ['app-branding'] })
    branding.refetch()
    toast.success('لوگو به حالت پیش‌فرض برگشت')
  }

  return (
    <Card className="w-full text-right">
      <CardHeader>
        <CardTitle>برند و شبکه</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">
          نام و لوگوی برنامه، و حالت میزبان/کلاینت روی شبکه محلی.
        </p>
      </CardHeader>
      <CardContent className="space-y-6 text-xs">
        {canMode && (
          <section className="space-y-4">
            <div>
              <h3 className="text-sm font-medium">برند</h3>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                نام و لوگویی که در برنامه و رسید دیده می‌شود.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="font-medium" htmlFor="app-display-name">نام برنامه</label>
              <div className="flex gap-2">
                <Input
                  id="app-display-name"
                  className="text-right"
                  value={nameValue}
                  onChange={e => setDisplayName(e.target.value)}
                  placeholder="تاردیس"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saveMutation.isPending || !nameValue.trim()}
                  onClick={() => {
                    saveMutation.mutate({ displayName: nameValue.trim() })
                  }}
                >
                  ذخیره نام
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="font-medium">لوگو</p>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex size-14 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/15">
                  <img
                    src={branding.logoSrc}
                    alt=""
                    className="max-h-10 max-w-10 object-contain"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handlePickLogo}
                  >
                    انتخاب لوگو…
                  </Button>
                  {branding.hasCustomLogo && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={handleClearLogo}
                    >
                      بازگردانی پیش‌فرض
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                PNG، JPG، WEBP یا SVG. برای آیکون Dock بهتر است PNG باشد.
              </p>
            </div>
          </section>
        )}

        {canMode && canConnection && <Separator />}

        {(canMode || canConnection) && (
          <section className="space-y-4">
            <div>
              <h3 className="text-sm font-medium">شبکه</h3>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                حالت میزبان یا کلاینت و اتصال روی شبکه محلی.
              </p>
            </div>

            {canMode && (
              <div className="space-y-1.5">
                <label className="font-medium">حالت برنامه</label>
                <Select
                  value={mode}
                  onValueChange={(v) => {
                    saveMutation.mutate({ mode: v })
                  }}
                >
                  <SelectTrigger className="w-full text-right">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="host">میزبان (Host) — دیتابیس روی این سیستم</SelectItem>
                    <SelectItem value="client">کلاینت — اتصال به میزبان روی شبکه</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {canMode && mode === 'host' && (
              <div className="space-y-1.5">
                <label className="font-medium" htmlFor="host-port">پورت سرور میزبان</label>
                <div className="flex gap-2">
                  <Input
                    id="host-port"
                    className="text-left"
                    dir="ltr"
                    value={currentPort}
                    onChange={e => setHostPort(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saveMutation.isPending}
                    onClick={() => {
                      const n = Number(currentPort)
                      if (!Number.isFinite(n) || n < 1 || n > 65535) {
                        toast.error('پورت معتبر نیست')
                        return
                      }
                      saveMutation.mutate({ hostPort: n })
                    }}
                  >
                    ذخیره پورت
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  کلاینت‌ها باید به
                  {' '}
                  <span dir="ltr" className="font-mono">
                    http://&lt;IP-این-سیستم&gt;:
                    {currentPort}
                  </span>
                  {' '}
                  وصل شوند.
                </p>
              </div>
            )}

            {canConnection && mode === 'client' && (
              <div className="space-y-1.5">
                <label className="font-medium" htmlFor="host-url">آدرس میزبان</label>
                <Input
                  id="host-url"
                  className="text-left font-mono"
                  dir="ltr"
                  placeholder="http://192.168.1.20:4317"
                  value={currentUrl}
                  onChange={e => setHostUrl(e.target.value)}
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={testing || !currentUrl.trim()}
                    onClick={handleTest}
                  >
                    {testing ? 'در حال تست…' : 'تست اتصال'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saveMutation.isPending || !currentUrl.trim()}
                    onClick={() => {
                      saveMutation.mutate({
                        hostUrl: currentUrl.trim().replace(/\/+$/, ''),
                      })
                    }}
                  >
                    ذخیره آدرس
                  </Button>
                </div>
              </div>
            )}

            {canMode && mode === 'host' && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={testing}
                  onClick={handleTest}
                >
                  {testing ? 'در حال تست…' : 'تست سلامت محلی'}
                </Button>
              </div>
            )}
          </section>
        )}
      </CardContent>
    </Card>
  )
}

export default SystemSettings
