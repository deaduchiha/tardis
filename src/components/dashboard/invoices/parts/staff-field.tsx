import type { InvoiceFormValues } from './types';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { StaffSharesEditor } from '@/components/dashboard/staff/staff-shares-editor';
import { Field, FieldLabel } from '@/components/ui/field';

/** «کارشناسان (پورسانت)» — who worked on this sale or job; several people split it. */
export function StaffField() {
  const { control } = useFormContext<InvoiceFormValues>();
  const type = useWatch({ control, name: 'type' });
  if (!['sell', 'service', 'repair'].includes(type)) return null;

  return (
    <Controller
      name="staff"
      control={control}
      render={({ field }) => (
        <Field className="w-full md:col-span-2">
          <FieldLabel>کارشناسان (پورسانت)</FieldLabel>
          <StaffSharesEditor rows={field.value} onChange={field.onChange} />
        </Field>
      )}
    />
  );
}
