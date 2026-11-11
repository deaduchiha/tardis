// src/components/error-page.tsx
import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router';
import { RiAlertLine, RiArrowGoBackLine, RiRefreshLine, RiHome4Line } from '@remixicon/react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { reportClientError } from '@/lib/report-error';
import { useEffect } from 'react';
import { ConnectionSettingsLink } from '@/routes/route';

export function ErrorPage() {
  const error = useRouteError();
  const navigate = useNavigate();

  const isHttp = isRouteErrorResponse(error);
  const status = isHttp ? error.status : 500;
  const isNotFound = status === 404;

  useEffect(() => {
    if (!isHttp) reportClientError(error);
  }, [error, isHttp]);

  const details = error instanceof Error ? (error.stack ?? error.message) : String(error);

  return (
    <div dir="rtl" className="flex min-h-[60vh] items-center justify-center p-6">
      <Card className="w-full max-w-md text-center">
        <CardHeader className="items-center gap-3">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <RiAlertLine className="size-7" />
          </div>
          <CardTitle>{isNotFound ? 'صفحه پیدا نشد' : 'مشکلی پیش آمده است'}</CardTitle>
          <CardDescription>
            {isNotFound
              ? 'آدرسی که وارد کرده‌اید وجود ندارد.'
              : 'اطلاعات شما ذخیره شده است. لطفاً دوباره تلاش کنید.'}
          </CardDescription>
        </CardHeader>

        <CardContent dir="ltr" className="flex flex-wrap justify-center gap-2">
          {/* The app opens straight on /dashboard, so there may be no page to go back to */}
          <Button
            variant="outline"
            onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/dashboard'))}
          >
            <RiArrowGoBackLine /> بازگشت
          </Button>
          <Button variant="outline" onClick={() => navigate('/dashboard')}>
            <RiHome4Line /> صفحه اصلی
          </Button>
          {!isNotFound && (
            <Button onClick={() => window.location.reload()}>
              <RiRefreshLine /> تلاش مجدد
            </Button>
          )}
        </CardContent>

        <CardContent>
          <ConnectionSettingsLink onConnected={() => window.location.reload()} />
        </CardContent>

        {import.meta.env.DEV && !isHttp && (
          <pre
            dir="ltr"
            className="mx-6 mb-6 max-h-48 overflow-auto rounded-md bg-muted p-3 text-left text-xs"
          >
            {details}
          </pre>
        )}
      </Card>
    </div>
  );
}
