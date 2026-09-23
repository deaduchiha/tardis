import type { FieldArrayTableColumn } from '@/components/field-array-table'
import { RiAddLine, RiDeleteBin7Line } from '@remixicon/react'
import { Button } from '@/components/ui/button'

export interface InvoiceItemsListProps {
  title: string
  description?: string
  namePrefix: string
  columns: FieldArrayTableColumn[]
  fields: readonly { id: string }[]
  onAppend: () => void
  /** Remove the row at the given index */
  onRemove: (_index: number) => void
  getRowInvalid?: (_index: number) => boolean
  emptyMessage?: string
  addRowLabel?: string
  removeRowLabel?: string
}

export function InvoiceItemsList({
  title,
  description,
  namePrefix,
  columns,
  fields,
  onAppend,
  onRemove,
  getRowInvalid,
  emptyMessage = 'ردیفی وجود ندارد',
  addRowLabel = 'افزودن ردیف',
  removeRowLabel = 'حذف ردیف',
}: InvoiceItemsListProps) {
  const hasRows = fields.length > 0
  const canRemoveRow = fields.length > 1

  return (
    <section className="rounded-lg border border-border bg-card shadow-sm" dir="rtl" aria-label={title}>
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {description && (
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
              {description}
            </p>
          )}
        </div>
      </header>

      {!hasRows
        ? (
            <div
              className="flex flex-col items-center justify-center border-b border-dashed border-border bg-muted/20 px-4 py-10 text-center"
              role="status"
            >
              <p className="text-xs text-muted-foreground">{emptyMessage}</p>
            </div>
          )
        : (
            <div className="divide-y divide-border">
              {fields.map((field, index) => {
                const rowInvalid = getRowInvalid?.(index) ?? false
                return (
                  <article
                    key={field.id}
                    data-invalid={rowInvalid || undefined}
                    className={`px-4 py-4 transition-colors ${rowInvalid ? 'bg-destructive/5' : 'bg-background'
                    }`}
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 rounded-full bg-muted px-2.5 py-1">
                        <span className="text-[11px] font-medium text-muted-foreground">
                          ردیف
                        </span>
                        <span className="text-[11px] font-semibold text-foreground">
                          {index + 1}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {rowInvalid && (
                          <span className="text-[11px] font-medium text-destructive">
                            لطفاً خطاهای این ردیف را برطرف کنید
                          </span>
                        )}
                        {canRemoveRow && (
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() => onRemove(index)}
                            // className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            aria-label={`${removeRowLabel} ${index + 1}`}
                          >
                            <RiDeleteBin7Line className="size-3.5" aria-hidden />
                            <span>{removeRowLabel}</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {columns.map(col => (
                        <div
                          key={col.header}
                          className="flex min-w-0 flex-col gap-1.5"
                        >
                          <span className="text-[11px] font-medium text-muted-foreground">
                            {col.header}
                          </span>
                          <div className="min-w-0 [&:has(textarea)]:min-w-[220px]">
                            {col.render({
                              index,
                              namePrefix,
                              field: field as { id: string } & Record<string, unknown>,
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </article>
                )
              })}
            </div>
          )}

      <footer className="flex items-center justify-between gap-2 border-t border-border bg-muted/10 px-4 py-2.5">
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={onAppend}
          className="gap-1.5"
        >
          <RiAddLine className="size-3.5" aria-hidden />
          <span className="text-xs">{addRowLabel}</span>
        </Button>
      </footer>
    </section>
  )
}
