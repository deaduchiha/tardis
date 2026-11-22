import { RiLink, RiLinkUnlink } from '@remixicon/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldContent, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/server/api/client';

const when = (ms: number) => new Date(ms).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });

/** Link the host to the online dashboard by signing in with a tardis-games admin account. */
function OnlineDashboard() {
  const queryClient = useQueryClient();
  const { data, isError } = useQuery(
    apiClient.shopSync.status.queryOptions({ refetchInterval: 10_000, retry: false }),
  );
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
    }),
  );

  const unlink = useMutation(
    apiClient.shopSync.unlink.mutationOptions({
      onSuccess(res) {
        if (res.revokedOnline) toast.success('اتصال قطع شد');
        else
          toast.warning(
            'اتصال در این سیستم قطع شد. برای لغو دسترسی، از گزارش فروشگاه در سایت استفاده کنید.',
          );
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
          هر ۱۵ دقیقه خلاصهٔ فروش، تعداد موجودی و کالاهای کم‌موجودی به {data?.site} ارسال می‌شود.
        </p>
      </CardHeader>
      <CardContent>
        {data?.linked && (
          <p className="mb-3 text-sm text-muted-foreground">
            {data.successAt
              ? `آخرین ارسال موفق: ${when(data.successAt)}`
              : 'هنوز گزارشی ارسال نشده است.'}
          </p>
        )}
        {isError ? (
          <p role="alert">برای مدیریت اتصال از سیستم میزبان استفاده کنید.</p>
        ) : data?.linked && data.issue !== 'relink' && data.issue !== 'rejected' ? (
          <div className="space-y-3 text-sm">
            <p>
              وصل است{data.linkedAs ? ` با حساب «${data.linkedAs}»` : ''}
              {data.linkedAt ? ` از ${when(data.linkedAt)}` : ''}.
            </p>
            {data.issue === 'storage' && (
              <p role="alert">کلید امن در دسترس نیست. تنظیمات امنیت سیستم را بررسی کنید.</p>
            )}
            {(data.pending || data.issue === 'retry') && (
              <p role="status">گزارش در انتظار ارسال است.</p>
            )}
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
              {data?.issue === 'relink'
                ? 'دسترسی ارسال گزارش پایان یافته است. دوباره متصل شوید.'
                : data?.issue === 'rejected'
                  ? 'سایت گزارش را نپذیرفت. نسخهٔ برنامه و سایت را بررسی کنید و دوباره متصل شوید.'
                  : 'با حساب مجاز سایت وارد شوید تا این فروشگاه وصل شود.'}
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
            {link.isError && (
              <p role="alert" className="text-xs text-destructive">
                {link.error.message || 'اتصال ناموفق بود.'}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              {data?.linked && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={unlink.isPending || link.isPending}
                  onClick={() => unlink.mutate()}
                >
                  قطع اتصال
                </Button>
              )}
              <Button type="submit" size="sm" disabled={link.isPending || unlink.isPending}>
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
