import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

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
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <p className="text-xs font-semibold">{title}</p>
        {description && (
          <p className="text-[11px] text-muted-foreground">{description}</p>
        )}
      </div>

      <Table className="border" dir="rtl">
        <TableHeader>
          <TableRow>
            {columns.map(col => (
              <TableHead key={col.header} className="text-right text-[11px] text-muted-foreground">
                {col.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {fields.length === 0
            ? (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="h-16 text-center text-[11px] text-muted-foreground"
                  >
                    {emptyMessage}
                  </TableCell>
                </TableRow>
              )
            : (
                fields.map((field, index) => {
                  const rowInvalid = getRowInvalid?.(index) ?? false
                  return (
                    <TableRow
                      key={field.id}
                      data-invalid={rowInvalid || undefined}
                      className={rowInvalid ? 'bg-destructive/5' : undefined}
                    >
                      {columns.map(col => (
                        <TableCell key={col.header} className="p-2">
                          {col.render({
                            index,
                            namePrefix,
                            field: field as { id: string } & Record<string, unknown>,
                          })}
                        </TableCell>
                      ))}
                    </TableRow>
                  )
                })
              )}
        </TableBody>
      </Table>

      <div className="flex justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onAppend}>
          {addRowLabel}
        </Button>
        {fields.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRemoveLast}
          >
            {removeRowLabel}
          </Button>
        )}
      </div>
    </div>
  )
}
