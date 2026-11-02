import type { Role } from '@/constants/permissions';
import { setAuthToken } from '@/lib/auth';
import type { ApiClientOutputs } from '@/server/api/client';
import { useMutation } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldContent, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { getRoleLabel } from '@/constants/permissions';
import { apiClient } from '@/server/api/client';

export type IUser = ApiClientOutputs['user']['listUsers']['data'][number];

interface UserFormProps {
  user?: IUser;
  roles: Role[];
  onSuccess?: () => void;
}

interface UserFormInput {
  name: string;
  username: string;
  phoneNumber: string;
  password: string;
  role: Role;
}

function UserForm({ user, roles, onSuccess }: UserFormProps) {
  const isEdit = !!user;

  const form = useForm<UserFormInput>({
    defaultValues: {
      name: user?.name ?? '',
      username: user?.username ?? '',
      phoneNumber: user?.phoneNumber ?? '',
      password: '',
      role: (user?.role as Role | undefined) ?? roles[0] ?? 'accountant',
    },
  });

  const createMutation = useMutation(
    apiClient.user.createAccountant.mutationOptions({
      onSuccess() {
        toast.success('کاربر با موفقیت ایجاد شد');
        onSuccess?.();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ایجاد کاربر');
      },
      meta: { form },
    }),
  );

  const updateMutation = useMutation(
    apiClient.user.updateUser.mutationOptions({
      onSuccess(data) {
        if (data.token) setAuthToken(data.token);
        toast.success('کاربر با موفقیت به‌روزرسانی شد');
        onSuccess?.();
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در به‌روزرسانی کاربر');
      },
      meta: { form },
    }),
  );

  const isPending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = form.handleSubmit((values) => {
    const payload = {
      name: values.name.trim(),
      username: values.username.trim(),
      phoneNumber: values.phoneNumber.trim(),
      role: values.role,
    };

    if (isEdit && user) {
      updateMutation.mutate({
        id: user.id,
        ...payload,
        ...(values.password.trim() ? { password: values.password } : {}),
      });
      return;
    }

    createMutation.mutate({
      ...payload,
      password: values.password,
    });
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isEdit ? 'ویرایش کاربر' : 'افزودن کاربر'}</DialogTitle>
        <DialogDescription>
          {isEdit
            ? 'اطلاعات کاربر را ویرایش کنید. رمز عبور را فقط در صورت نیاز به تغییر وارد کنید.'
            : 'اطلاعات کاربر جدید را وارد کنید.'}
        </DialogDescription>
      </DialogHeader>

      <form id="user-form" onSubmit={onSubmit} className="space-y-4">
        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <Controller
            name="name"
            control={form.control}
            rules={{ required: 'نام الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="user-form-name">نام</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="user-form-name"
                    className="text-right"
                    placeholder="نام کاربر"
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
                <FieldLabel htmlFor="user-form-username">نام کاربری</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="user-form-username"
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
                <FieldLabel htmlFor="user-form-phone">شماره تماس</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="user-form-phone"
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
              validate: (value) => {
                if (isEdit) {
                  if (!value) return true;
                  if (value.length < 8) return 'رمز عبور حداقل ۸ کاراکتر باشد';
                  return true;
                }
                if (!value) return 'رمز عبور الزامی است';
                if (value.length < 8) return 'رمز عبور حداقل ۸ کاراکتر باشد';
                return true;
              },
            }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="user-form-password">
                  {isEdit ? 'رمز عبور جدید (اختیاری)' : 'رمز عبور'}
                </FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="user-form-password"
                    type="password"
                    className="text-right"
                    autoComplete="new-password"
                    placeholder={isEdit ? 'برای عدم تغییر خالی بگذارید' : 'حداقل ۸ کاراکتر'}
                    aria-invalid={fieldState.invalid}
                  />
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />

          <Controller
            name="role"
            control={form.control}
            rules={{ required: 'نقش الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="sm:col-span-2">
                <FieldLabel>نقش</FieldLabel>
                <FieldContent>
                  <Select value={field.value} onValueChange={(v) => field.onChange(v as Role)}>
                    <SelectTrigger className="w-full text-right">
                      <SelectValue placeholder="انتخاب نقش" />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((role) => (
                        <SelectItem key={role} value={role}>
                          {getRoleLabel(role)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />
        </FieldGroup>
      </form>

      <DialogFooter>
        <Button type="submit" form="user-form" disabled={isPending || roles.length === 0}>
          {isPending
            ? isEdit
              ? 'در حال ذخیره…'
              : 'در حال ایجاد…'
            : isEdit
              ? 'ذخیره تغییرات'
              : 'ایجاد کاربر'}
        </Button>
      </DialogFooter>
    </>
  );
}

export default UserForm;
