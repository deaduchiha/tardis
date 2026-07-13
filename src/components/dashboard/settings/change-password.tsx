import { RiLockPasswordLine } from '@remixicon/react'
import { useMutation } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Field,
  FieldContent,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { apiClient } from '@/server/api/client'

interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

function ChangePassword() {
  const form = useForm<ChangePasswordInput>({
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  })

  const mutation = useMutation(
    apiClient.user.updatePassword.mutationOptions({
      onSuccess() {
        toast.success('رمز عبور با موفقیت تغییر کرد')
        form.reset()
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در تغییر رمز عبور')
      },
    }),
  )

  const onSubmit = form.handleSubmit((values) => {
    if (values.newPassword !== values.confirmPassword) {
      form.setError('confirmPassword', { message: 'تکرار رمز عبور مطابقت ندارد' })
      return
    }

    mutation.mutate({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    })
  })

  return (
    <Card className="w-full text-right mt-6">
      <CardHeader>
        <CardTitle>تغییر رمز عبور</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">
          رمز عبور حساب خود را به‌روزرسانی کنید.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Controller
              name="currentPassword"
              control={form.control}
              rules={{ required: 'رمز عبور فعلی الزامی است' }}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid} className="sm:col-span-2">
                  <FieldLabel htmlFor="current-password">رمز عبور فعلی</FieldLabel>
                  <FieldContent>
                    <Input
                      {...field}
                      id="current-password"
                      type="password"
                      className="text-right"
                      autoComplete="current-password"
                      aria-invalid={fieldState.invalid}
                    />
                    <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                  </FieldContent>
                </Field>
              )}
            />

            <Controller
              name="newPassword"
              control={form.control}
              rules={{
                required: 'رمز عبور جدید الزامی است',
                minLength: { value: 8, message: 'رمز عبور حداقل ۸ کاراکتر باشد' },
              }}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="new-password">رمز عبور جدید</FieldLabel>
                  <FieldContent>
                    <Input
                      {...field}
                      id="new-password"
                      type="password"
                      className="text-right"
                      autoComplete="new-password"
                      placeholder="حداقل ۸ کاراکتر"
                      aria-invalid={fieldState.invalid}
                    />
                    <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                  </FieldContent>
                </Field>
              )}
            />

            <Controller
              name="confirmPassword"
              control={form.control}
              rules={{ required: 'تکرار رمز عبور الزامی است' }}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="confirm-password">تکرار رمز عبور جدید</FieldLabel>
                  <FieldContent>
                    <Input
                      {...field}
                      id="confirm-password"
                      type="password"
                      className="text-right"
                      autoComplete="new-password"
                      aria-invalid={fieldState.invalid}
                    />
                    <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                  </FieldContent>
                </Field>
              )}
            />
          </FieldGroup>

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={mutation.isPending}>
              <RiLockPasswordLine className="size-4" />
              <span className="mr-1">
                {mutation.isPending ? 'در حال ذخیره…' : 'ذخیره رمز عبور'}
              </span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

export default ChangePassword
