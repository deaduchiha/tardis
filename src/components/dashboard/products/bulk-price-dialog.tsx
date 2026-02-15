import { useMutation } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Field,
  FieldContent,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiClient } from '@/server/api/client'

type BulkScope = 'all' | 'selected' | 'category'
type BulkMode = 'percent' | 'fixed'
type BulkDirection = 'increase' | 'decrease'

interface BulkPriceDialogProps {
  open: boolean
  onOpenChange: (_open: boolean) => void
  selectedProductIds: number[]
  onSuccess: () => void
}

interface BulkPriceFormValues {
  scope: BulkScope
  category: 'secondHand' | 'new' | 'accessory'
  mode: BulkMode
  direction: BulkDirection
  value: string
}

export function BulkPriceDialog(props: BulkPriceDialogProps) {
  const {
    open,
    onOpenChange,
    selectedProductIds,
    onSuccess,
  } = props
  const form = useForm<BulkPriceFormValues>({
    defaultValues: {
      scope: 'all',
      category: 'secondHand',
      mode: 'percent',
      direction: 'increase',
      value: '',
    },
  })

  const scope = form.watch('scope')
  const mode = form.watch('mode')

  const bulkPriceMutation = useMutation(
    apiClient.products.bulkUpdatePrices.mutationOptions({
      onSuccess(data) {
        toast.success(`${data.updatedCount.toLocaleString('fa-IR')} محصول به‌روزرسانی شد`)
        onSuccess()
        onOpenChange(false)
        form.reset()
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در به‌روزرسانی گروهی قیمت')
      },
    }),
  )

  const handleSubmit = form.handleSubmit((values) => {
    const valueNum = values.mode === 'percent'
      ? Number(values.value)
      : Math.round(Number(values.value))

    if (Number.isNaN(valueNum) || valueNum < 0) {
      toast.error('مقدار معتبر وارد کنید')
      return
    }

    if (values.scope === 'selected' && selectedProductIds.length === 0) {
      toast.error('حداقل یک محصول را در جدول انتخاب کنید')
      return
    }

    bulkPriceMutation.mutate({
      scope: values.scope,
      productIds: values.scope === 'selected' ? selectedProductIds : undefined,
      category: values.scope === 'category' ? values.category : undefined,
      mode: values.mode,
      direction: values.direction,
      value: valueNum,
    })
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next)
          form.reset()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>قیمت‌گذاری گروهی</DialogTitle>
          <DialogDescription>
            قیمت همه محصولات، محصولات انتخاب‌شده در جدول، یا محصولات یک دسته را به‌صورت درصد یا مبلغ ثابت افزایش یا کاهش دهید.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <FieldGroup>
            <Field>
              <FieldLabel>اعمال روی</FieldLabel>
              <FieldContent>
                <Controller
                  name="scope"
                  control={form.control}
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <SelectTrigger className="text-right w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">همه محصولات</SelectItem>
                        <SelectItem value="selected">
                          محصولات انتخاب‌شده
                          {selectedProductIds.length > 0 && ` (${selectedProductIds.length})`}
                        </SelectItem>
                        <SelectItem value="category">بر اساس دسته</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </FieldContent>
            </Field>

            {scope === 'category' && (
              <Field>
                <FieldLabel>دسته</FieldLabel>
                <FieldContent>
                  <Controller
                    name="category"
                    control={form.control}
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                      >
                        <SelectTrigger className="text-right w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="secondHand">دست دوم</SelectItem>
                          <SelectItem value="new">نو</SelectItem>
                          <SelectItem value="accessory">لوازم جانبی</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  />
                </FieldContent>
              </Field>
            )}

            <Field>
              <FieldLabel>نوع تغییر</FieldLabel>
              <FieldContent>
                <Controller
                  name="mode"
                  control={form.control}
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <SelectTrigger className="text-right w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="percent">درصد</SelectItem>
                        <SelectItem value="fixed">مبلغ ثابت (تومان)</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </FieldContent>
            </Field>

            <Field>
              <FieldLabel>افزایش یا کاهش</FieldLabel>
              <FieldContent>
                <Controller
                  name="direction"
                  control={form.control}
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <SelectTrigger className="text-right w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="increase">افزایش</SelectItem>
                        <SelectItem value="decrease">کاهش</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </FieldContent>
            </Field>

            <Field>
              <FieldLabel>
                {mode === 'percent' ? 'درصد' : 'مبلغ (تومان)'}
              </FieldLabel>
              <FieldContent>
                <Controller
                  name="value"
                  control={form.control}
                  render={({ field }) => (
                    <div>
                      <Input
                        {...field}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        step={mode === 'percent' ? 1 : 1000}
                        placeholder={mode === 'percent' ? 'مثلاً 10' : 'مثلاً 50000'}
                        className="text-right"
                        required
                      />

                      {!!field.value && mode !== 'percent' && (
                        <span className="text-xs text-muted-foreground mt-1">
                          {Number(field.value).toLocaleString('fa')}
                          {' '}
                          تومان
                        </span>
                      )}
                    </div>
                  )}
                />

              </FieldContent>
            </Field>
          </FieldGroup>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              انصراف
            </Button>
            <Button type="submit" disabled={bulkPriceMutation.isPending}>
              {bulkPriceMutation.isPending ? 'در حال اعمال...' : 'اعمال تغییر'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
