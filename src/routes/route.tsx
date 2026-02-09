import { useMutation } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { redirect, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import * as authClient from '@/lib/auth-client'
import { cn } from '@/lib/utils'

export async function loginLoader() {
  const { data } = await authClient.getSession()
  if (data)
    return redirect('/dashboard')
  return null
}

function LoginPage() {
  const navigate = useNavigate()
  const form = useForm({
    defaultValues: {
      username: '',
      password: '',
    },
  })

  const { mutate: login, isPending } = useMutation({
    mutationFn: async (values: { username: string, password: string }) => {
      const result = await authClient.login(values.username, values.password)
      return result
    },
    onSuccess() {
      navigate('/dashboard')
    },
    onError(e) {
      const message = e instanceof Error ? e.message : 'ورود ناموفق بود'
      if (message.includes('Invalid') || message.includes('invalid')) {
        form.setError('root', { message: 'نام کاربری یا رمز عبور صحیح نیست' })
      }
      else {
        form.setError('root', { message })
      }
    },
  })

  const onSubmit = form.handleSubmit((values) => {
    login({ username: values.username, password: values.password })
  })

  return (
    <div className="flex min-h-svh w-full items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm">
        <div className={cn('flex flex-col gap-6')}>
          <Card>
            <CardHeader>
              <CardTitle>وارد حساب کاربری خود شوید</CardTitle>
              <CardDescription>
                مقادیر خود را وارد کنید تا وارد حساب کاربری خود شوید
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form id="login-form" onSubmit={onSubmit}>
                <FieldGroup>
                  <Controller
                    control={form.control}
                    name="username"
                    rules={{ required: 'نام کاربری الزامی است' }}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="username">نام کاربری</FieldLabel>
                        <Input
                          {...field}
                          id="username"
                          placeholder="نام کاربری خود را وارد کنید"
                          className="placeholder:text-right"
                          dir="ltr"
                        />
                        <FieldError>
                          {form.formState.errors.username?.message}
                        </FieldError>
                      </Field>
                    )}
                  />

                  <Controller
                    control={form.control}
                    name="password"
                    rules={{ required: 'رمز عبور الزامی است' }}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <div className="flex items-center">
                          <FieldLabel htmlFor="password">رمز عبور</FieldLabel>
                        </div>
                        <Input
                          {...field}
                          id="password"
                          type="password"
                          className="placeholder:text-right"
                          placeholder="رمز عبور خود را وارد کنید"
                          dir="ltr"
                        />
                        <FieldError>
                          {form.formState.errors.password?.message}
                        </FieldError>
                      </Field>
                    )}
                  />

                  <FieldError>
                    {form.formState.errors.root?.message}
                  </FieldError>

                  <Field>
                    <Button type="submit" form="login-form" disabled={isPending}>
                      {isPending ? 'در حال ورود...' : 'ورود'}
                    </Button>
                  </Field>
                </FieldGroup>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

export default LoginPage
