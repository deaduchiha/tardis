import { RiLink, RiLinkUnlink } from '@remixicon/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldContent, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/server/api/client';

const when = (ms: number) => new Date(ms).toLocaleString('fa-IR');

/** Link the host to the online dashboard by signing in with a tardis-games admin account. */
function OnlineDashboard() {
  const queryClient = useQueryClient();
  const { data } = useQuery(apiClient.shopSync.status.queryOptions());
  const form = useForm({ defaultValues: { phone: '', password: '' } });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: apiClient.shopSync.status.key() });

  const link = useMutation(
    apiClient.shopSync.link.mutationOptions({
      onSuccess() {
        toast.success('فروشگاه به داشبورد آنلاین وصل شد');
        form.reset();
        void refresh();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'اتصال ناموفق بود');
      },
    }),
  );

  const unlink = useMutation(
    apiClient.shopSync.unlink.mutationOptions({
      onSuccess(res) {
        if (res.revokedOnline) toast.success('اتصال قطع شد');
        else toast.warning('اتصال در این سیستم قطع شد، ولی سایت در دسترس نبود.');
        void refresh();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'قطع اتصال ناموفق بود');
      },
    }),
  );

  return (
    <Card className="w-full text-right">
      <CardHeader>
        <CardTitle>داشبورد آنلاین</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">
          هر ۱۵ دقیقه یک نسخهٔ فقط‌خواندنی (کاربران، موجودی کالا، گزارش فروش) به {data?.site} فرستاده
          می‌شود. رمزها، شماره‌ها و نام مشتری‌ها فرستاده نمی‌شوند.
        </p>
      </CardHeader>
      <CardContent>
        {data?.linked ? (
          <div className="space-y-3 text-sm">
            <p>
              وصل است{data.linkedAs ? ` با حساب «${data.linkedAs}»` : ''}
              {data.linkedAt ? ` از ${when(data.linkedAt)}` : ''}.
            </p>
            <p className="text-muted-foreground">
              {data.lastSync
                ? `آخرین ارسال: ${when(data.lastSync.at)} — ${data.lastSync.ok ? 'موفق' : 'ناموفق (دوباره تلاش می‌شود)'}`
                : 'هنوز ارسالی از زمان روشن شدن برنامه انجام نشده.'}
            </p>
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={unlink.isPending}
                onClick={() => unlink.mutate({})}
              >
                <RiLinkUnlink className="size-4" />
                <span className="mr-1">قطع اتصال</span>
              </Button>
            </div>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={form.handleSubmit((values) => link.mutate(values))}>
            <p className="text-sm text-muted-foreground">
              با حساب ادمین سایت وارد شوید تا این فروشگاه وصل شود. رمز عبور ذخیره نمی‌شود.
            </p>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="sync-phone">شماره موبایل</FieldLabel>
                <FieldContent>
                  <Input
                    {...form.register('phone', { required: true })}
                    id="sync-phone"
                    dir="ltr"
                    inputMode="tel"
                    autoComplete="username"
                  />
                </FieldContent>
              </Field>
              <Field>
                <FieldLabel htmlFor="sync-password">رمز عبور</FieldLabel>
                <FieldContent>
                  <Input
                    {...form.register('password', { required: true })}
                    id="sync-password"
                    type="password"
                    autoComplete="current-password"
                  />
                </FieldContent>
              </Field>
            </FieldGroup>
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={link.isPending}>
                <RiLink className="size-4" />
                <span className="mr-1">{link.isPending ? 'در حال اتصال…' : 'اتصال'}</span>
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

export default OnlineDashboard;
