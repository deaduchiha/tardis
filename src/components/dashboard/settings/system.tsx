import type { AppUpdateStatus, UpdateAuthState } from '@/server/api/client'
import { RiFileCopyLine, RiRefreshLine } from '@remixicon/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { HostPicker } from '@/components/host-picker'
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
  const canDiagnostics = canMode || canConnection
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

  const diagnosticsQuery = useQuery({
    queryKey: ['network-diagnostics'],
    queryFn: async () => {
      if (!window.electronAPI?.getNetworkDiagnostics)
        throw new Error('Electron API unavailable')
      return window.electronAPI.getNetworkDiagnostics()
    },
    enabled: canDiagnostics,
    staleTime: 10_000,
  })

  const [hostUrl, setHostUrl] = useState('')
  const [hostPort, setHostPort] = useState('4317')
  const [displayName, setDisplayName] = useState('')
  const [testing, setTesting] = useState(false)
  const [showHostPicker, setShowHostPicker] = useState(false)
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus>({ status: 'idle' })
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateAuth, setUpdateAuth] = useState<UpdateAuthState>({ configured: false, source: 'none' })
  const [githubTokenInput, setGithubTokenInput] = useState('')
  const [savingUpdateToken, setSavingUpdateToken] = useState(false)

  const { data: appVersion } = useQuery({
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

  useEffect(() => {
    if (!window.electronAPI?.getUpdateAuthState)
      return
    void window.electronAPI.getUpdateAuthState().then(setUpdateAuth)
  }, [])

  useEffect(() => {
    if (config?.displayName)
      setDisplayName(config.displayName)
    if (config?.hostPort)
      setHostPort(String(config.hostPort))
    if (config?.hostUrl)
      setHostUrl(config.hostUrl)
  }, [config?.displayName, config?.hostPort, config?.hostUrl])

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
      queryClient.invalidateQueries({ queryKey: ['network-diagnostics'] })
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
  const diag = diagnosticsQuery.data

  const copyText = async (text: string, okMessage: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(okMessage)
    }
    catch {
      toast.error('کپی ناموفق بود')
    }
  }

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
      void diagnosticsQuery.refetch()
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

  const updateStatusLabel = (() => {
    switch (updateStatus.status) {
      case 'checking':
        return 'در حال بررسی…'
      case 'available':
        return `نسخه ${updateStatus.version} در دسترس است و در حال دانلود است.`
      case 'downloading':
        return `در حال دانلود${updateStatus.version ? ` نسخه ${updateStatus.version}` : ''}… ${updateStatus.percent}%`
      case 'downloaded':
        return `نسخه ${updateStatus.version} آماده نصب است.`
      case 'not-available':
        return 'برنامه به‌روز است.'
      case 'disabled':
        return updateStatus.reason
      case 'error':
        return updateStatus.message
      default:
        return 'برای بررسی نسخه جدید از دکمه زیر استفاده کنید.'
    }
  })()

  const handleCheckUpdate = async () => {
    if (!window.electronAPI?.checkForUpdates)
      return
    setCheckingUpdate(true)
    try {
      const status = await window.electronAPI.checkForUpdates()
      setUpdateStatus(status)
      if (status.status === 'not-available')
        toast.success('برنامه به‌روز است')
      else if (status.status === 'available' || status.status === 'downloading')
        toast.message(`نسخه ${'version' in status && status.version ? status.version : ''} در حال دریافت است`)
      else if (status.status === 'downloaded')
        toast.success(`نسخه ${status.version} آماده نصب است`)
      else if (status.status === 'disabled')
        toast.message(status.reason)
      else if (status.status === 'error')
        toast.error(status.message)
    }
    finally {
      setCheckingUpdate(false)
    }
  }

  const handleInstallUpdate = async () => {
    const result = await window.electronAPI?.installUpdate()
    if (result && !result.ok)
      toast.error(result.error ?? 'نصب به‌روزرسانی ناموفق بود')
  }

  const updateAuthLabel = updateAuth.configured
    ? updateAuth.source === 'env'
      ? 'توکن از متغیر محیطی (TARDIS_GH_UPDATE_TOKEN یا GH_TOKEN) خوانده می‌شود.'
      : 'توکن GitHub در این سیستم ذخیره شده است.'
    : 'برای مخزن خصوصی، یک PAT با دسترسی فقط خواندن Releases لازم است.'

  const handleSaveUpdateToken = async () => {
    if (!window.electronAPI?.setGithubUpdateToken)
      return
    setSavingUpdateToken(true)
    try {
      const state = await window.electronAPI.setGithubUpdateToken(
        githubTokenInput.trim() || null,
      )
      setUpdateAuth(state)
      setGithubTokenInput('')
      toast.success(state.configured ? 'توکن به‌روزرسانی ذخیره شد' : 'توکن حذف شد')
    }
    catch {
      toast.error('ذخیره توکن ناموفق بود')
    }
    finally {
      setSavingUpdateToken(false)
    }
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

        {canMode && (
          <>
            <Separator />
            <section className="space-y-3">
              <div>
                <h3 className="text-sm font-medium">به‌روزرسانی برنامه</h3>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  نسخه نصب‌شده از GitHub Releases (مخزن خصوصی) بررسی و در صورت وجود نسخه جدید دانلود می‌شود.
                </p>
              </div>
              <div className="space-y-1.5 rounded-lg border border-border/60 bg-muted/20 p-3">
                <p className="text-[11px] font-medium">احراز هویت GitHub</p>
                <p className="text-[11px] text-muted-foreground">{updateAuthLabel}</p>
                {updateAuth.source !== 'env' && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      type="password"
                      className="font-mono text-left"
                      dir="ltr"
                      autoComplete="off"
                      placeholder="ghp_… یا github_pat_…"
                      value={githubTokenInput}
                      onChange={e => setGithubTokenInput(e.target.value)}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={savingUpdateToken}
                      onClick={handleSaveUpdateToken}
                    >
                      {githubTokenInput.trim() ? 'ذخیره توکن' : 'حذف توکن ذخیره‌شده'}
                    </Button>
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground">
                  توکن فقط روی همین PC در
                  {' '}
                  <span className="font-mono" dir="ltr">tardis-update-auth.json</span>
                  {' '}
                  نگه‌داری می‌شود. برای استقرار گروهی می‌توانید متغیر
                  {' '}
                  <span className="font-mono" dir="ltr">TARDIS_GH_UPDATE_TOKEN</span>
                  {' '}
                  را در Windows تنظیم کنید.
                </p>
              </div>
              <p className="text-[11px]">
                <span className="text-muted-foreground">نسخه فعلی: </span>
                <span className="font-mono" dir="ltr">{appVersion ?? '—'}</span>
              </p>
              <p className="text-[11px] text-muted-foreground">{updateStatusLabel}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={checkingUpdate || updateStatus.status === 'checking' || updateStatus.status === 'downloading'}
                  onClick={handleCheckUpdate}
                >
                  <RiRefreshLine className="size-4" />
                  <span className="mr-1">بررسی به‌روزرسانی</span>
                </Button>
                {updateStatus.status === 'downloaded' && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleInstallUpdate}
                  >
                    ری‌استارت و نصب
                  </Button>
                )}
              </div>
            </section>
          </>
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
                  کلاینت‌ها باید دقیقاً به یکی از آدرس‌های زیر وصل شوند (با
                  {' '}
                  <span className="font-mono" dir="ltr">http://</span>
                  ). تست سلامت محلی روی
                  {' '}
                  <span className="font-mono" dir="ltr">127.0.0.1</span>
                  {' '}
                  کافی نیست — فایروال ویندوز باید پورت را برای شبکه خصوصی باز کند.
                </p>
                {(diag?.clientUrls?.length ?? 0) > 0 && (
                  <div className="space-y-1.5 rounded-lg border border-border/60 bg-muted/20 p-2.5">
                    <p className="font-medium">آدرس‌های LAN برای کلاینت</p>
                    {diag!.clientUrls.map(url => (
                      <div key={url} className="flex items-center justify-between gap-2">
                        <code className="font-mono text-[11px]" dir="ltr">{url}</code>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2"
                          onClick={() => copyText(url, 'آدرس کپی شد')}
                        >
                          <RiFileCopyLine className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
                {diag?.firewallCommand && (
                  <div className="space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5">
                    <p className="font-medium text-amber-800 dark:text-amber-300">
                      دستور فایروال ویندوز (Admin CMD)
                    </p>
                    <code className="block break-all font-mono text-[10px]" dir="ltr">
                      {diag.firewallCommand}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7"
                      onClick={() => copyText(diag.firewallCommand, 'دستور فایروال کپی شد')}
                    >
                      <RiFileCopyLine className="size-3.5" />
                      <span className="mr-1">کپی دستور</span>
                    </Button>
                  </div>
                )}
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
                <p className="text-[11px] text-muted-foreground">
                  حتماً با
                  {' '}
                  <span className="font-mono" dir="ltr">http://</span>
                  {' '}
                  شروع شود. از IP نمایش‌داده‌شده روی سیستم میزبان استفاده کنید.
                </p>
                <p className="text-[11px] text-muted-foreground">
                  اگر IP میزبان تغییر کند، این سیستم خودکار آن را دوباره در شبکه پیدا می‌کند.
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setShowHostPicker(v => !v)}
                  >
                    {showHostPicker ? 'بستن جستجو' : 'جستجوی میزبان در شبکه'}
                  </Button>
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
                {showHostPicker && (
                  <div className="rounded-lg border border-border/60 p-3">
                    <HostPicker
                      currentHostId={config?.pairedHostId}
                      onConnected={(result) => {
                        setHostUrl(result.host.url)
                        setShowHostPicker(false)
                        void refetch()
                        void diagnosticsQuery.refetch()
                      }}
                    />
                  </div>
                )}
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

        {canDiagnostics && (
          <>
            <Separator />
            <section className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium">عیب‌یابی اتصال (sudo)</h3>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    وضعیت شبکه، سلامت میزبان و آخرین خطوط
                    {' '}
                    <span className="font-mono text-[10px]">app.log</span>
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={diagnosticsQuery.isFetching}
                  onClick={() => diagnosticsQuery.refetch()}
                >
                  <RiRefreshLine className="size-4" />
                  <span className="mr-1">بروزرسانی</span>
                </Button>
              </div>

              {diagnosticsQuery.isLoading
                ? <p className="text-[11px] text-muted-foreground">در حال بارگذاری…</p>
                : diagnosticsQuery.isError
                  ? <p className="text-[11px] text-destructive">دریافت وضعیت ناموفق بود.</p>
                  : diag
                    ? (
                        <div className="grid gap-2 rounded-lg border border-border/60 bg-muted/20 p-3 sm:grid-cols-2">
                          <p>
                            <span className="text-muted-foreground">حالت: </span>
                            {diag.mode}
                          </p>
                          <p>
                            <span className="text-muted-foreground">پلتفرم: </span>
                            <span className="font-mono">{diag.platform}</span>
                          </p>
                          <p className="sm:col-span-2">
                            <span className="text-muted-foreground">Base URL: </span>
                            <span className="font-mono" dir="ltr">
                              {diag.resolvedBaseUrl ?? diag.resolveError ?? '—'}
                            </span>
                          </p>
                          <p className="sm:col-span-2">
                            <span className="text-muted-foreground">سلامت: </span>
                            {diag.health.ok
                              ? (
                                  <span className="text-emerald-700 dark:text-emerald-400">
                                    OK
                                    {diag.health.body && typeof diag.health.body === 'object'
                                      && 'serverId' in diag.health.body
                                      ? ` · serverId ${(diag.health.body as { serverId?: string }).serverId}`
                                      : ''}
                                  </span>
                                )
                              : (
                                  <span className="text-destructive">
                                    {diag.health.code}
                                    {diag.health.error ? ` — ${diag.health.error}` : ''}
                                  </span>
                                )}
                          </p>
                          {diag.mode === 'host' && (
                            <p className="sm:col-span-2 text-[11px] text-muted-foreground">
                              از یک PC دیگر مرورگر را روی
                              {' '}
                              <span className="font-mono" dir="ltr">
                                {diag.clientUrls[0] ?? `http://<LAN-IP>:${diag.hostPort}`}
                                /health
                              </span>
                              {' '}
                              باز کنید؛ باید JSON با
                              {' '}
                              <span className="font-mono">ok: true</span>
                              {' '}
                              ببینید.
                            </p>
                          )}
                          {diag.logPath && (
                            <div className="sm:col-span-2 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-medium">آخرین لاگ‌ها</p>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2"
                                  onClick={() => copyText(diag.logPath, 'مسیر لاگ کپی شد')}
                                >
                                  <RiFileCopyLine className="size-3.5" />
                                  <span className="mr-1">کپی مسیر</span>
                                </Button>
                              </div>
                              <p className="break-all font-mono text-[10px] text-muted-foreground" dir="ltr">
                                {diag.logPath}
                              </p>
                              <pre
                                className="max-h-48 overflow-auto rounded-lg border border-border/60 bg-neutral-950 p-2 text-left font-mono text-[10px] leading-relaxed text-neutral-100"
                                dir="ltr"
                              >
                                {diag.recentLog?.trim() || '(log empty)'}
                              </pre>
                            </div>
                          )}
                        </div>
                      )
                    : null}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  )
}

export default SystemSettings
