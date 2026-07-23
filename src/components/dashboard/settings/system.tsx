import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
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
import { usePermission } from '@/hooks/use-permission'
import { clearApiBaseUrlCache } from '@/server/api/client'

function SystemSettings() {
  const canMode = usePermission('api:system:mode')
  const canConnection = usePermission('api:system:connection')
  const queryClient = useQueryClient()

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
  const [testing, setTesting] = useState(false)

  const saveMutation = useMutation({
    mutationFn: async (patch: Record<string, unknown>) => {
      if (!window.electronAPI?.setAppConfig)
        throw new Error('Electron API unavailable')
      return window.electronAPI.setAppConfig(patch)
    },
    onSuccess() {
      clearApiBaseUrlCache()
      queryClient.invalidateQueries({ queryKey: ['app-config'] })
      refetch()
      toast.success('تنظیمات ذخیره شد. برای اعمال کامل، برنامه را یک‌بار ببندید و دوباره باز کنید.')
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

  return (
    <Card className="w-full text-right mt-6">
      <CardHeader>
        <CardTitle>سیستم و شبکه محلی</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">
          حالت میزبان/کلاینت و آدرس سرور مشترک روی وای‌فای. فقط مدیر سیستم به این بخش دسترسی دارد.
        </p>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        {canMode && (
          <div className="space-y-2">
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
          <div className="space-y-2">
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
          <div className="space-y-2">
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
      </CardContent>
    </Card>
  )
}

export default SystemSettings
