import type { FieldValues, Path } from 'react-hook-form'
import type { ApiClientOutputs } from '@/server/api/client'
import { RiArrowDownSLine } from '@remixicon/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Controller, useFormContext, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { apiClient } from '@/server/api/client'

export type PartItemPickerRow = ApiClientOutputs['parts']['getPartItemsForPicker']['items'][number]

interface PartItemPickerProps<T extends FieldValues> {
  name: Path<T>
  errorId: string
  /** Other selected partItemIds on this form (for include when editing depleted stock). */
  includePartItemIds?: number[]
  onPartItemSelect?: (_item: PartItemPickerRow) => void
  required?: boolean
}

export function PartItemPicker<T extends FieldValues>({
  name,
  errorId,
  includePartItemIds,
  onPartItemSelect,
  required = true,
}: PartItemPickerProps<T>) {
  const { control } = useFormContext<T>()
  const [open, setOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const currentValue = useWatch({ control, name }) as number | null

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300)
    return () => clearTimeout(t)
  }, [searchTerm])

  useEffect(() => {
    if (!open)
      return
    const id = requestAnimationFrame(() => searchInputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [open])

  const includeIds = Array.from(new Set([
    ...(includePartItemIds ?? []),
    ...(currentValue != null && currentValue > 0 ? [currentValue] : []),
  ]))

  const { data, isFetching } = useQuery({
    ...apiClient.parts.getPartItemsForPicker.queryOptions({
      input: {
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
        ...(includeIds.length ? { includePartItemIds: includeIds } : {}),
        limit: 40,
      },
    }),
    enabled: open || (currentValue != null && currentValue > 0),
  })

  const items = data?.items ?? []
  const selected = currentValue != null
    ? items.find(i => i.id === currentValue)
    : undefined

  return (
    <Controller
      name={name}
      control={control}
      rules={required
        ? {
            validate: v => (v != null && v !== '') ? true : 'انتخاب زیرقطعه الزامی است',
          }
        : undefined}
      render={({ field, fieldState }) => {
        const triggerLabel = field.value == null
          ? 'انتخاب زیرقطعه'
          : (selected?.partLabel
            ?? (typeof field.value === 'number' ? `شناسه ${field.value}` : 'در حال بارگذاری...'))

        return (
          <div className="space-y-1">
            <Popover
              open={open}
              onOpenChange={(next) => {
                setOpen(next)
                if (next)
                  setSearchTerm('')
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={open}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={fieldState.error ? errorId : undefined}
                  className="w-full justify-between text-right font-normal"
                >
                  <span className="truncate">{triggerLabel}</span>
                  <RiArrowDownSLine className="size-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="p-0" align="start">
                <div className="border-b p-2">
                  <Input
                    ref={searchInputRef}
                    type="search"
                    placeholder="جستجو نام قطعه یا سریال..."
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    className="h-8 text-right"
                    autoComplete="off"
                  />
                </div>
                <div className="max-h-64 overflow-auto p-1">
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right text-xs hover:bg-muted"
                    onClick={() => {
                      field.onChange(null)
                      setOpen(false)
                    }}
                  >
                    پاک کردن
                  </button>
                  {isFetching && items.length === 0 && (
                    <p className="py-2 text-center text-[11px] text-muted-foreground">در حال بارگذاری...</p>
                  )}
                  {!isFetching && items.length === 0 && (
                    <p className="py-2 text-center text-[11px] text-muted-foreground">نتیجه‌ای یافت نشد</p>
                  )}
                  {items.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      className="flex w-full cursor-pointer flex-col items-stretch rounded-sm px-2 py-2 text-right text-xs hover:bg-muted"
                      onClick={() => {
                        field.onChange(item.id)
                        onPartItemSelect?.(item)
                        setOpen(false)
                      }}
                    >
                      <span className="font-medium">{item.partLabel}</span>
                      <span className="text-[10px] text-muted-foreground">
                        موجودی:
                        {' '}
                        {item.availableQty}
                        {' · '}
                        خرید:
                        {' '}
                        {item.cost.toLocaleString('fa-IR')}
                        {' · '}
                        فروش:
                        {' '}
                        {item.sellPrice.toLocaleString('fa-IR')}
                      </span>
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
            <FieldError errors={fieldState.error ? [fieldState.error] : undefined} id={errorId} />
          </div>
        )
      }}
    />
  )
}
