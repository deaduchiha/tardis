import type { ApiClientOutputs } from '@/server/api/client';
import { useMutation } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldContent, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/server/api/client';

export type IPart = ApiClientOutputs['parts']['getParts']['data'][number];

interface PartFormProps {
  part?: IPart;
  onSuccess?: () => void;
}

interface PartFormInput {
  name: string;
}

function PartForm({ part, onSuccess }: PartFormProps) {
  const form = useForm<PartFormInput>({
    defaultValues: {
      name: part?.name ?? '',
    },
  });

  const mutation = useMutation(
    apiClient.parts.createOrUpdatePart.mutationOptions({
      onSuccess() {
        toast.success(`قطعه با موفقیت ${part ? 'به‌روزرسانی' : 'ایجاد'} شد`);
        onSuccess?.();
      },
      onError(error: { message?: string }) {
        toast.error(error.message ?? 'خطا در ثبت قطعه');
      },
      meta: { form },
    }),
  );

  const onSubmit = form.handleSubmit((values) => {
    mutation.mutate({
      id: part?.id,
      name: values.name.trim(),
    });
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{part ? 'ویرایش قطعه' : 'افزودن قطعه'}</DialogTitle>
        <DialogDescription>
          {part ? 'نام قطعه را ویرایش کنید' : 'نام قطعه جدید را وارد کنید'}
        </DialogDescription>
      </DialogHeader>

      <form id="part-form" onSubmit={onSubmit} className="space-y-4">
        <FieldGroup>
          <Controller
            name="name"
            control={form.control}
            rules={{ required: 'نام قطعه الزامی است' }}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="part-form-name">نام قطعه</FieldLabel>
                <FieldContent>
                  <Input
                    {...field}
                    id="part-form-name"
                    className="text-right"
                    placeholder="مثلاً مجموعه پیچ‌ها"
                    aria-invalid={fieldState.invalid}
                  />
                  <FieldError errors={fieldState.error ? [fieldState.error] : undefined} />
                </FieldContent>
              </Field>
            )}
          />
        </FieldGroup>
      </form>

      <DialogFooter>
        <Button type="submit" form="part-form" disabled={mutation.isPending}>
          {mutation.isPending
            ? part
              ? 'در حال ذخیره…'
              : 'در حال ایجاد…'
            : part
              ? 'ذخیره تغییرات'
              : 'ایجاد قطعه'}
        </Button>
      </DialogFooter>
    </>
  );
}

export default PartForm;
