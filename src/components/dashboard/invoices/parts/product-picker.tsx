import type { Path } from 'react-hook-form'
import type { InvoiceFormValues } from './types'
import type { ApiClientOutputs } from '@/server/api/client'
import { RiArrowDownSLine } from '@remixicon/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Controller, useFormContext } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { apiClient } from '@/server/api/client'

type Product = ApiClientOutputs['products']['getProducts']['data'][number]

interface ProductPickerProps {
  name: Path<InvoiceFormValues>
  errorId: string
  /**
   * Called when a product is chosen from the list; use to e.g. set that row's price
   * from product.price or trigger other product-specific UI.
   */
  onProductSelect?: (_product: Product) => void
  onSelect?: () => void
}

export function ProductPicker({ name, errorId, onProductSelect, onSelect }: ProductPickerProps) {
  const { control } = useFormContext<InvoiceFormValues>()
  const [open, setOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)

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

  return (
    <Controller
      name={name}
      control={control}
      rules={{
        validate: v => (v != null && v !== '') ? true : 'انتخاب محصول الزامی است',
      }}
      render={({ field, fieldState }) => (
        <ProductPickerUI
          value={field.value as number | null}
          onChange={(id, product) => {
            field.onChange(id)
            if (product != null)
              onProductSelect?.(product)
            onSelect?.()
          }}
          invalid={fieldState.invalid}
          errorId={fieldState.error ? errorId : undefined}
          error={fieldState.error}
          open={open}
          setOpen={setOpen}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          debouncedSearch={debouncedSearch}
          searchInputRef={searchInputRef}
        />
      )}
    />
  )
}

interface ProductPickerUIProps {
  value: number | null
  onChange: (_productId: number | null, _product?: Product) => void
  invalid: boolean
  errorId: string | undefined
  error: { message?: string } | undefined
  open: boolean
  setOpen: (_open: boolean) => void
  searchTerm: string
  setSearchTerm: (_v: string) => void
  debouncedSearch: string
  searchInputRef: React.RefObject<HTMLInputElement | null>
}

function ProductPickerUI({
  value,
  onChange,
  invalid,
  errorId,
  error,
  open,
  setOpen,
  searchTerm,
  setSearchTerm,
  debouncedSearch,
  searchInputRef,
}: ProductPickerUIProps) {
  const { data: selectedProductData } = useQuery({
    ...apiClient.products.getProduct.queryOptions({ input: { id: value! } }),
    enabled: value != null && value > 0,
  })

  const { data: searchData, isFetching: searchLoading } = useQuery({
    ...apiClient.products.getProducts.queryOptions({
      input: {
        page: 1,
        pageSize: 20,
        sort: { field: 'id', direction: 'desc' },
        ...(debouncedSearch ? { search: debouncedSearch } : {}),
      },
    }),
    enabled: open,
  })

  const searchResults = searchData?.data ?? []
  const product = selectedProductData?.product
  const triggerLabel = value == null
    ? 'انتخاب محصول'
    : (product
        ? `${product.name} (موجودی: ${product.qty ?? 0})`
        : 'در حال بارگذاری...')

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
            aria-invalid={invalid}
            aria-describedby={errorId}
            className="w-full justify-between text-right font-normal"
          >
            <span className="truncate">
              {triggerLabel}
            </span>
            <RiArrowDownSLine className="size-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
          <div className="border-b p-2">
            <Input
              ref={searchInputRef as React.RefObject<HTMLInputElement>}
              type="search"
              placeholder="جستجو با نام محصول..."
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
                onChange(null, undefined)
                setOpen(false)
              }}
            >
              پاک کردن
            </button>
            {searchLoading && searchResults.length === 0 && (
              <p className="py-2 text-center text-muted-foreground text-[11px]">در حال بارگذاری...</p>
            )}
            {!searchLoading && searchResults.length === 0 && debouncedSearch && (
              <p className="py-2 text-center text-muted-foreground text-[11px]">نتیجه‌ای یافت نشد</p>
            )}
            {searchResults.map((p: Product) => (
              <button
                key={p.id}
                type="button"
                className="flex w-full cursor-pointer items-center rounded-sm px-2 py-2 text-right text-xs hover:bg-muted"
                onClick={() => {
                  onChange(p.id, p)
                  setOpen(false)
                }}
              >
                {p.name}
                {' '}
                (موجودی:
                {p.qty ?? 0}
                )
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <FieldError errors={error ? [error] : undefined} id={errorId} />
    </div>
  )
}
