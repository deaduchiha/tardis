import { useMutation } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { setAuthToken } from '@/lib/auth';
import { queryClient, resetAuthSessionCache } from '@/query-client';
import { apiClient } from '@/server/api/client';

const FIELDS = [
  { name: 'name', label: 'نام', ltr: false },
  { name: 'phoneNumber', label: 'شماره تلفن', ltr: true },
  { name: 'username', label: 'نام کاربری', ltr: true },
  { name: 'password', label: 'رمز عبور (حداقل ۸ کاراکتر)', ltr: true },
] as const;

/** Fresh install: the first user becomes the owner (sudo). */
export function OwnerSetupForm() {
  const navigate = useNavigate();
  const form = useForm({
    defaultValues: { name: '', phoneNumber: '', username: '', password: '' },
  });

  const { mutate, isPending } = useMutation(
    apiClient.user.setupOwner.mutationOptions({
      onSuccess: async (data) => {
        setAuthToken(data.token);
        resetAuthSessionCache();
        await queryClient.fetchQuery(apiClient.user.me.queryOptions());
        navigate('/dashboard');
      },
      onError: (e) => form.setError('root', { message: e.message }),
    }),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>ساخت حساب مدیر</CardTitle>
        <CardDescription>اولین کاربر برنامه، مدیر سیستم خواهد بود</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit((values) => mutate(values))}>
          <FieldGroup>
            {FIELDS.map(({ name, label, ltr }) => (
              <Controller
                key={name}
                control={form.control}
                name={name}
                rules={{
                  required: 'این فیلد اجباری است',
                  ...(name === 'password' && {
                    minLength: { value: 8, message: 'حداقل ۸ کاراکتر' },
                  }),
                }}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor={`owner-${name}`}>{label}</FieldLabel>
                    <Input
                      {...field}
                      id={`owner-${name}`}
                      type={name === 'password' ? 'password' : 'text'}
                      dir={ltr ? 'ltr' : undefined}
                    />
                    <FieldError>{fieldState.error?.message}</FieldError>
                  </Field>
                )}
              />
            ))}
            <FieldError>{form.formState.errors.root?.message}</FieldError>
            <Field>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'در حال ساخت...' : 'ساخت حساب و ورود'}
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
