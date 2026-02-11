import { RiAddLine, RiDeleteBin7Line } from '@remixicon/react'
import { Button } from '@/components/ui/button'

export interface FieldArrayTableColumn {
  header: string
  /** Render cell content. Use Controller + Input/Select with name `${namePrefix}.${index}.fieldKey` */
  render: (_ctx: {
    index: number
    namePrefix: string
    field: { id: string } & Record<string, unknown>
  }) => React.ReactNode
}

export interface FieldArrayTableProps {
  title: string
  description?: string
  namePrefix: string
  columns: FieldArrayTableColumn[]
  /** Array of field objects from useFieldArray (each must have `id`) */
  fields: readonly { id: string }[]
  onAppend: () => void
  onRemoveLast: () => void
  /** When provided, marks rows with validation errors (e.g. from formState.errors) for styling and aria-invalid */
  getRowInvalid?: (_index: number) => boolean
  emptyMessage?: string
  addRowLabel?: string
  removeRowLabel?: string
}

export function FieldArrayTable({
  title,
  description,
  namePrefix,
  columns,
  fields,
  onAppend,
  onRemoveLast,
  getRowInvalid,
  emptyMessage = 'ردیفی وجود ندارد',
  addRowLabel = 'افزودن ردیف',
  removeRowLabel = 'حذف آخرین ردیف',
}: FieldArrayTableProps) {
  const hasRows = fields.length > 0

  return (
    <div className="border border-border bg-background" dir="rtl">
      {/* Header */}
      <div className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        {description && (
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        )}
      </div>

      {/* List of item blocks (no table) */}
      {!hasRows
        ? (
            <div
              className="flex flex-col items-center justify-center border-b border-border border-dashed bg-muted/20 py-12 px-4 text-center"
              role="status"
            >
              <p className="text-sm text-muted-foreground">{emptyMessage}</p>
            </div>
          )
        : (
            <ul className="divide-y divide-border">
              {fields.map((field, index) => {
                const rowInvalid = getRowInvalid?.(index) ?? false
                return (
                  <li
                    key={field.id}
                    data-invalid={rowInvalid || undefined}
                    className={`px-4 py-4 transition-colors ${
                      rowInvalid ? 'bg-destructive/5' : 'bg-background'
                    }`}
                  >
                    <div className="grid grid-cols-1 gap-4 min-w-0 sm:grid-cols-2 lg:grid-cols-3">
                      {columns.map(col => (
                        <div
                          key={col.header}
                          className="flex flex-col gap-1.5 min-w-0"
                        >
                          <span className="text-xs font-medium text-muted-foreground">
                            {col.header}
                          </span>
                          <div className="min-w-0 [&:has(textarea)]:min-w-[200px]">
                            {col.render({
                              index,
                              namePrefix,
                              field: field as { id: string } & Record<string, unknown>,
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

      {/* Actions */}
      <div className="flex items-center gap-2 border-t border-border bg-muted/10 px-4 py-2">
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={onAppend}
          className="gap-1.5"
        >
          <RiAddLine className="size-3.5" aria-hidden />
          {addRowLabel}
        </Button>
        {hasRows && fields.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRemoveLast}
            className="gap-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
          >
            <RiDeleteBin7Line className="size-3.5" aria-hidden />
            {removeRowLabel}
          </Button>
        )}
      </div>
    </div>
  )
}
