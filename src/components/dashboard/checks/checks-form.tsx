import type { Path } from 'react-hook-form'
import type { FieldArrayTableColumn } from '@/components/field-array-table'
import { RiArrowDownSLine } from '@remixicon/react'
import { useMutation } from '@tanstack/react-query'
import { Controller, FormProvider, useFieldArray, useForm, useFormContext } from 'react-hook-form'
import { toast } from 'sonner'
import { FieldArrayTable } from '@/components/field-array-table'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { formatDateForInput, parseLocalDate, toLocalDateString } from '@/lib/utils'
import { apiClient } from '@/server/api/client'

export interface CheckLineValues {
  checkDate: string
  amount: number | null
  notes: string
}

export interface ChecksFormValues {
  checks: CheckLineValues[]
}

function emptyLine(): CheckLineValues {
  return {
    checkDate: formatDateForInput(new Date()),
    amount: null,
    notes: '',
  }
}

function DateField({
  name,
  label,
}: {
  name: Path<ChecksFormValues>
  label: string
}) {
  const { control } = useFormContext<ChecksFormValues>()
  return (
    <Controller
      name={name}
      control={control}
      rules={{
        validate: (v) => {
          if (!v || typeof v !== 'string' || !v.trim())
            return `${label} الزامی است`
          return true
        },
      }}
      render={({ field, fieldState }) => {
        const selectedDate = field.value ? parseLocalDate(String(field.value)) : undefined
        return (
          <div className="space-y-1">
            <Popover modal={false}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-between font-normal"
                  aria-invalid={fieldState.invalid}
                >
                  {selectedDate
                    ? selectedDate.toLocaleDateString('fa-IR')
                    : `انتخاب ${label}`}
                  <RiArrowDownSLine className="size-4 text-muted-foreground" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto overflow-visible p-0">
                <Calendar
                  mode="single"
                  captionLayout="dropdown"
                  selected={selectedDate}
                  onSelect={(date) => {
                    if (!date)
                      return
                    field.onChange(toLocalDateString(date))
                  }}
                />
              </PopoverContent>
            </Popover>
            {fieldState.error && (
              <p className="text-[11px] text-destructive">{fieldState.error.message}</p>
            )}
          </div>
        )
      }}
    />
  )
}

function useCheckColumns(): FieldArrayTableColumn[] {
  const { control } = useFormContext<ChecksFormValues>()

  return [
    {
      header: 'تاریخ چک',
      render: ({ index, namePrefix }) => (
        <DateField
          name={`${namePrefix}.${index}.checkDate` as Path<ChecksFormValues>}
          label="تاریخ چک"
        />
      ),
    },
    {
      header: 'مبلغ',
      render: ({ index, namePrefix }) => (
        <Controller
          name={`${namePrefix}.${index}.amount` as Path<ChecksFormValues>}
          control={control}
          rules={{
            validate: (v) => {
              const n = Number(v)
              if (!Number.isFinite(n) || n < 1)
                return 'مبلغ باید بیشتر از صفر باشد'
              return true
            },
          }}
          render={({ field, fieldState }) => (
            <Input
              type="number"
              min={1}
              className="text-left"
              dir="ltr"
              aria-invalid={fieldState.invalid}
              value={field.value == null ? '' : String(field.value)}
              onChange={(e) => {
                const raw = e.target.value
                field.onChange(raw === '' ? null : Number(raw))
              }}
              onBlur={field.onBlur}
            />
          )}
        />
      ),
    },
    {
      header: 'توضیحات',
      render: ({ index, namePrefix }) => (
        <Controller
          name={`${namePrefix}.${index}.notes` as Path<ChecksFormValues>}
          control={control}
          render={({ field }) => (
            <Textarea
              rows={2}
              className="text-right"
              value={String(field.value ?? '')}
              onChange={e => field.onChange(e.target.value)}
              onBlur={field.onBlur}
            />
          )}
        />
      ),
    },
  ]
}

function ChecksItemsSection() {
  const { control, formState } = useFormContext<ChecksFormValues>()
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'checks',
  })
  const columns = useCheckColumns()

  return (
    <FieldArrayTable
      title="چک‌ها"
      description="پس از ثبت، وضعیت هر چک از لیست قابل تغییر است"
      namePrefix="checks"
      columns={columns}
      fields={fields}
      onAppend={() => append(emptyLine())}
      onRemove={remove}
      getRowInvalid={index => Boolean(formState.errors.checks?.[index])}
      emptyMessage="چکی اضافه نشده"
      addRowLabel="افزودن چک"
      removeRowLabel="حذف"
    />
  )
}

export function ChecksForm({
  onSuccess,
}: {
  onSuccess: () => void
}) {
  const form = useForm<ChecksFormValues>({
    defaultValues: {
      checks: [emptyLine()],
    },
  })

  const mutation = useMutation(
    apiClient.checks.createMany.mutationOptions({
      onSuccess() {
        toast.success('چک‌ها با موفقیت ثبت شدند')
        onSuccess()
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در ثبت چک')
      },
    }),
  )

  return (
    <FormProvider {...form}>
      <form
        className="space-y-4"
        onSubmit={form.handleSubmit((values) => {
          const lines = values.checks
            .filter(line => Number(line.amount) >= 1 && line.checkDate)
            .map(line => ({
              checkDate: parseLocalDate(line.checkDate),
              amount: Number(line.amount),
              notes: line.notes.trim() || null,
            }))

          if (lines.length === 0) {
            toast.error('حداقل یک چک معتبر وارد کنید')
            return
          }

          mutation.mutate({ checks: lines })
        })}
      >
        <ChecksItemsSection />
        <div className="flex justify-end">
          <Button type="submit" disabled={mutation.isPending}>
            ثبت چک‌ها
          </Button>
        </div>
      </form>
    </FormProvider>
  )
}
