import { RiDownload2Line, RiFolder3Line, RiUpload2Line } from '@remixicon/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiClient } from '@/server/api/client';

const BACKUP_BASE_DIR_KEY = 'tardis.backupBaseDir';

function Backup({ showRestore = false }: { showRestore?: boolean }) {
  const [baseDir, setBaseDir] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(BACKUP_BASE_DIR_KEY);
  });

  const { data: auto } = useQuery(apiClient.backup.autoBackupStatus.queryOptions());
  const autoWarning = auto && (auto.lastError || auto.daysSinceOk === null || auto.daysSinceOk > 3);

  const pickDirMutation = useMutation(
    apiClient.backup.pickBackupDirectory.mutationOptions({
      onSuccess(data) {
        if (data.success && data.baseDir) {
          setBaseDir(data.baseDir);
          if (typeof window !== 'undefined')
            window.localStorage.setItem(BACKUP_BASE_DIR_KEY, data.baseDir);

          toast.success('پوشهٔ پشتیبان‌گیری ذخیره شد');
        } else if (!data.canceled) {
          toast.error('انتخاب پوشهٔ پشتیبان‌گیری ناموفق بود');
        }
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در انتخاب پوشهٔ پشتیبان‌گیری');
      },
    }),
  );

  const backupMutation = useMutation(
    apiClient.backup.backupDatabase.mutationOptions({
      onSuccess(data) {
        if (data.success) {
          const message = data.backupDir
            ? `پشتیبان در پوشهٔ زیر ذخیره شد:\n${data.backupDir}`
            : 'پشتیبان‌گیری با موفقیت انجام شد';

          toast.success(message);
        } else if (!data.canceled) {
          toast.error('پشتیبان‌گیری ناموفق بود');
        }
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در پشتیبان‌گیری از دیتابیس');
      },
    }),
  );

  const restoreMutation = useMutation(
    apiClient.backup.restoreDatabase.mutationOptions({
      onSuccess(data) {
        if (data.success) {
          toast.success('بازیابی با موفقیت انجام شد. برنامه چند ثانیه دیگر دوباره باز می‌شود.');
        } else if (!data.canceled) {
          toast.error('بازیابی ناموفق بود');
        }
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در بازیابی از پشتیبان');
      },
    }),
  );

  const handleChooseFolder = () => {
    pickDirMutation.mutate({});
  };

  const handleBackup = () => {
    if (!baseDir) {
      toast.error('ابتدا پوشهٔ پیش‌فرض پشتیبان‌گیری را انتخاب کنید');
      return;
    }

    backupMutation.mutate({
      baseDir,
    });
  };

  const handleRestore = () => {
    restoreMutation.mutate({});
  };

  const isBusy = pickDirMutation.isPending || backupMutation.isPending || restoreMutation.isPending;

  return (
    <Card className="w-full text-right">
      <CardHeader>
        <CardTitle>پشتیبان‌گیری و بازیابی دیتابیس</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">
          فقط روی سیستم میزبان. پوشهٔ انتخابی برای نسخهٔ پشتیبان روزانهٔ خودکار هم استفاده می‌شود؛ بهتر
          است فلش یا پوشهٔ شبکه باشد. بازیابی فقط برای مدیر سیستم است.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">پوشهٔ پیش‌فرض پشتیبان‌گیری:</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleChooseFolder}
              disabled={pickDirMutation.isPending}
            >
              <RiFolder3Line className="size-4" />
              <span className="mr-1">انتخاب پوشه</span>
            </Button>
          </div>
          <div className="rounded border bg-muted px-3 py-2 text-[11px] break-all">
            {baseDir ?? 'هنوز پوشه‌ای انتخاب نشده است.'}
          </div>
        </div>

        {auto && (
          <div
            className={`rounded border px-3 py-2 text-[11px] ${autoWarning ? 'border-destructive text-destructive' : 'bg-muted'}`}
          >
            <div>
              آخرین پشتیبان خودکار:{' '}
              {auto.lastOkAt ? new Date(auto.lastOkAt).toLocaleString('fa-IR') : 'هنوز انجام نشده'}
            </div>
            {auto.lastError && <div>آخرین خطا: {auto.lastError}</div>}
            {auto.sameDisk && <div>پوشه انتخاب نشده؛ نسخه‌ها روی همین دیسک هستند.</div>}
          </div>
        )}

        <div className="flex flex-wrap gap-2 justify-end">
          {showRestore && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRestore}
              disabled={isBusy}
            >
              <RiUpload2Line className="size-4" />
              <span className="mr-1">بازیابی از پشتیبان…</span>
            </Button>
          )}

          <Button type="button" size="sm" onClick={handleBackup} disabled={isBusy}>
            <RiDownload2Line className="size-4" />
            <span className="mr-1">
              {backupMutation.isPending ? 'در حال پشتیبان‌گیری…' : 'ساخت پشتیبان الان'}
            </span>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default Backup;
