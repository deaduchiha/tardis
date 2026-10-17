import { RiServerLine } from '@remixicon/react';
import { useMutation } from '@tanstack/react-query';
import { redirect, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { HostPicker } from '@/components/host-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useBranding } from '@/hooks/use-branding';

/** First-run screen: connect to a host found on the network, or make this PC the host. */
function SetupPage() {
  const navigate = useNavigate();
  const { displayName, logoSrc } = useBranding();

  const setupHost = useMutation({
    mutationFn: async () => {
      if (!window.electronAPI?.setupAsHost) throw new Error('Electron API unavailable');
      return window.electronAPI.setupAsHost();
    },
    onSuccess() {
      toast.success('این سیستم به عنوان میزبان تنظیم شد. برنامه دوباره باز می‌شود…');
    },
    onError(err: Error) {
      toast.error(err.message);
    },
  });

  return (
    <div className="flex min-h-svh w-full items-center justify-center p-6 md:p-10">
      <div className="flex w-full max-w-lg flex-col gap-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 ring-1 ring-primary/15">
            <img src={logoSrc} alt="" className="max-h-9 max-w-9 object-contain" />
          </div>
          <h1 className="text-lg font-semibold tracking-tight">{displayName}</h1>
          <p className="text-xs text-muted-foreground">راه‌اندازی اولیه این سیستم</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>اتصال به سیستم میزبان</CardTitle>
            <CardDescription>
              اگر برنامه روی سیستم اصلی فروشگاه نصب است، آن را از لیست زیر انتخاب کنید. اگر آدرس IP
              میزبان بعداً تغییر کند، این سیستم خودکار دوباره آن را پیدا می‌کند.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <HostPicker onConnected={() => navigate('/login')} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <RiServerLine className="size-4" />
              این سیستم، میزبان است
            </CardTitle>
            <CardDescription>
              دیتابیس اصلی روی همین سیستم ذخیره می‌شود و بقیه سیستم‌ها به آن وصل می‌شوند. فقط یک سیستم
              در فروشگاه باید میزبان باشد.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={setupHost.isPending || setupHost.isSuccess}
              onClick={() => setupHost.mutate()}
            >
              {setupHost.isPending || setupHost.isSuccess
                ? 'در حال راه‌اندازی…'
                : 'تنظیم به عنوان میزبان'}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default SetupPage;

SetupPage.loader = async () => {
  const config = await window.electronAPI?.getAppConfig().catch(() => null);
  if (!config || config.setupCompleted) throw redirect('/login');
  return null;
};
