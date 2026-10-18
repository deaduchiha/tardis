import { useQuery } from '@tanstack/react-query';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiClient } from '@/server/api/client';
import type { InvoiceFormValues } from './types';

const NONE = 'none';

/** «کارشناس مسئول» — decides whose commission (پورسانت) this sale or job counts toward. */
export function StaffPicker() {
  const { control } = useFormContext<InvoiceFormValues>();
  const type = useWatch({ control, name: 'type' });
  const { data } = useQuery(apiClient.employees.options.queryOptions({ input: undefined }));
  if (!['sell', 'service', 'repair'].includes(type)) return null;
  const staff = data?.data ?? [];

  return (
    <Controller
      name="staffId"
      control={control}
      render={({ field }) => (
        <Field className="w-full">
          <FieldLabel>کارشناس مسئول (پورسانت)</FieldLabel>
          <Select
            value={field.value ? String(field.value) : NONE}
            onValueChange={(value) => field.onChange(value === NONE ? null : Number(value))}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="انتخاب کنید" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>بدون کارشناس</SelectItem>
              {staff.map((person) => (
                <SelectItem key={person.id} value={String(person.id)}>
                  {person.firstName} {person.lastName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
    />
  );
}
