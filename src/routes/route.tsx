import { useMutation } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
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
import { useBranding } from '@/hooks/use-branding'
import { removeAuthToken, setAuthToken } from '@/lib/auth'
import { formatNetworkError, isLikelyNetworkError, logClientNetworkError } from '@/lib/network-error'
import { cn } from '@/lib/utils'
import { queryClient, resetAuthSessionCache } from '@/query-client'
import { apiClient, resolveApiBaseUrl } from '@/server/api/client'

function LoginPage() {
  const navigate = useNavigate()
  const { displayName, logoSrc } = useBranding()
  const form = useForm({
    defaultValues: {
      username: '',
      password: '',
    },
  })

  useEffect(() => {
    document.title = displayName
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    link.href = logoSrc
  }, [displayName, logoSrc])

  const { mutate, isPending } = useMutation(apiClient.user.login.mutationOptions({
    meta: {
      form,
    },
    onSuccess: async (data) => {
      setAuthToken(data.token)
      resetAuthSessionCache()
      await queryClient.fetchQuery(apiClient.user.me.queryOptions())
      navigate('/dashboard')
    },
    onError: async (e) => {
      if (e.message === 'Invalid username or password') {
        form.setError('root', {
          message: 'نام کاربری یا رمز عبور صحیح نیست',
        })
        return
      }

      const baseUrl = await resolveApiBaseUrl().catch(() => '')
      const message = isLikelyNetworkError(e) || !e.message
        ? formatNetworkError(e, baseUrl)
        : e.message

      void logClientNetworkError({
        message: e.message || String(e),
        apiBaseUrl: baseUrl,
        context: 'login',
      })

      form.setError('root', { message })
    },
  }))

  const onSubmit = form.handleSubmit((values) => {
    mutate({
      username: values.username,
      password: values.password,
    })
  })

  return (
    <div className="flex min-h-svh w-full items-center justify-center p-6 md:p-10">
      <div className="w-full max-w-sm">
        <div className={cn('flex flex-col gap-6')}>
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 ring-1 ring-primary/15">
              <img src={logoSrc} alt="" className="max-h-9 max-w-9 object-contain" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight">{displayName}</h1>
          </div>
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

LoginPage.loader = () => {
  removeAuthToken()
  resetAuthSessionCache()
}
