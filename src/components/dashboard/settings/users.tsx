import { RiUserAddLine } from '@remixicon/react'
import { useMutation, useQuery } from '@tanstack/react-query'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { apiClient } from '@/server/api/client'

interface CreateAccountantInput {
  name: string
  username: string
  phoneNumber: string
  password: string
}

function roleLabel(role: string) {
  if (role === 'accountant')
    return 'حسابدار'
  if (role === 'admin')
    return 'ادمین'
  return role
}

function Users() {
  const form = useForm<CreateAccountantInput>({
    defaultValues: {
      name: '',
      username: '',
      phoneNumber: '',
      password: '',
    },
  })

  const { data, refetch, isLoading } = useQuery(
    apiClient.user.listUsers.queryOptions(),
  )

  const createMutation = useMutation(
    apiClient.user.createAccountant.mutationOptions({
      onSuccess() {
        toast.success('حسابدار با موفقیت ایجاد شد')
        form.reset()
        refetch()
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ایجاد حسابدار')
      },
    }),
  )

  const onSubmit = form.handleSubmit((values) => {
    createMutation.mutate({
      name: values.name.trim(),
      username: values.username.trim(),
      phoneNumber: values.phoneNumber.trim(),
      password: values.password,
    })
  })

  const users = data?.data ?? []

  return (
    <Card className="w-full text-right mt-6 mb-6">
      <CardHeader>
        <CardTitle>مدیریت کاربران</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">
          حسابداران جدید بسازید. حسابداران به تحلیل‌ها، بانک‌ها و تنظیمات دسترسی ندارند.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <form onSubmit={onSubmit} className="space-y-4">
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Controller
              name="name"
              control={form.control}
              rules={{ required: 'نام الزامی است' }}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="accountant-name">نام</FieldLabel>
                  <FieldContent>
                    <Input
                      {...field}
                      id="accountant-name"
                      className="text-right"
                      placeholder="نام حسابدار"
                      aria-invalid={fieldState.invalid}
                    />
                    <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                  </FieldContent>
                </Field>
              )}
            />

            <Controller
              name="username"
              control={form.control}
              rules={{ required: 'نام کاربری الزامی است' }}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="accountant-username">نام کاربری</FieldLabel>
                  <FieldContent>
                    <Input
                      {...field}
                      id="accountant-username"
                      className="text-right"
                      autoComplete="off"
                      placeholder="username"
                      aria-invalid={fieldState.invalid}
                    />
                    <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                  </FieldContent>
                </Field>
              )}
            />

            <Controller
              name="phoneNumber"
              control={form.control}
              rules={{ required: 'شماره تماس الزامی است' }}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="accountant-phone">شماره تماس</FieldLabel>
                  <FieldContent>
                    <Input
                      {...field}
                      id="accountant-phone"
                      className="text-right"
                      inputMode="tel"
                      placeholder="0912…"
                      aria-invalid={fieldState.invalid}
                    />
                    <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                  </FieldContent>
                </Field>
              )}
            />

            <Controller
              name="password"
              control={form.control}
              rules={{
                required: 'رمز عبور الزامی است',
                minLength: { value: 8, message: 'رمز عبور حداقل ۸ کاراکتر باشد' },
              }}
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="accountant-password">رمز عبور</FieldLabel>
                  <FieldContent>
                    <Input
                      {...field}
                      id="accountant-password"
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
          </FieldGroup>

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={createMutation.isPending}>
              <RiUserAddLine className="size-4" />
              <span className="mr-1">
                {createMutation.isPending ? 'در حال ایجاد…' : 'ایجاد حسابدار'}
              </span>
            </Button>
          </div>
        </form>

        <div className="space-y-2">
          <h3 className="text-xs font-medium">کاربران سیستم</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">نام</TableHead>
                <TableHead className="text-right">نام کاربری</TableHead>
                <TableHead className="text-right">شماره تماس</TableHead>
                <TableHead className="text-right">نقش</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading
                ? (
                    <TableRow>
                      <TableCell colSpan={4} className="h-16 text-center text-xs text-muted-foreground">
                        در حال بارگذاری…
                      </TableCell>
                    </TableRow>
                  )
                : users.length
                  ? users.map(user => (
                      <TableRow key={user.id}>
                        <TableCell className="text-xs">{user.name}</TableCell>
                        <TableCell className="text-xs">{user.username}</TableCell>
                        <TableCell className="text-xs">{user.phoneNumber}</TableCell>
                        <TableCell className="text-xs">{roleLabel(user.role)}</TableCell>
                      </TableRow>
                    ))
                  : (
                      <TableRow>
                        <TableCell colSpan={4} className="h-16 text-center text-xs text-muted-foreground">
                          کاربری یافت نشد
                        </TableCell>
                      </TableRow>
                    )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}

export default Users
