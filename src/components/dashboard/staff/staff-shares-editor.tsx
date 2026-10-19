import { RiAddLine, RiDeleteBinLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { equalizeRows, rowsError, type StaffRow } from '@/lib/invoice-staff';
import { apiClient } from '@/server/api/client';

const PLACEHOLDER = 'pick';

interface StaffSharesEditorProps {
  rows: StaffRow[];
  onChange: (rows: StaffRow[]) => void;
  disabled?: boolean;
}

/**
 * Who worked on a job and how it is split. One row is the usual case (100%); adding more people
 * splits the job equally, and each percent can still be edited by hand. The total must be 100%.
 */
export function StaffSharesEditor({ rows, onChange, disabled }: StaffSharesEditorProps) {
  const { data } = useQuery(apiClient.employees.options.queryOptions({ input: undefined }));
  const staff = data?.data ?? [];
  const total = rows.reduce((sum, row) => sum + (row.percent ?? 0), 0);
  const error = rowsError(rows);

  const update = (index: number, patch: Partial<StaffRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const add = () => onChange(equalizeRows([...rows, { employeeId: null, percent: null }]));
  const remove = (index: number) => onChange(equalizeRows(rows.filter((_, i) => i !== index)));

  return (
    <div className="space-y-2">
      {rows.length === 0 && <p className="text-sm text-muted-foreground">بدون کارشناس</p>}
      {rows.map((row, index) => (
        <div key={index} className="flex items-center gap-2">
          <Select
            value={row.employeeId != null ? String(row.employeeId) : PLACEHOLDER}
            onValueChange={(value) =>
              update(index, { employeeId: value === PLACEHOLDER ? null : Number(value) })
            }
            disabled={disabled}
          >
            <SelectTrigger className="min-w-0 flex-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={PLACEHOLDER}>انتخاب کارشناس</SelectItem>
              {staff
                // A person can only appear once per job
                .filter(
                  (person) =>
                    person.id === row.employeeId ||
                    !rows.some((other) => other.employeeId === person.id),
                )
                .map((person) => (
                  <SelectItem key={person.id} value={String(person.id)}>
                    {person.firstName} {person.lastName}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <div className="flex w-28 items-center gap-1">
            <Input
              type="number"
              min={0}
              max={100}
              step={0.01}
              dir="ltr"
              disabled={disabled}
              value={row.percent ?? ''}
              onChange={(e) =>
                update(index, { percent: e.target.value === '' ? null : Number(e.target.value) })
              }
              aria-label="سهم از کار (٪)"
            />
            <span className="text-sm text-muted-foreground">٪</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={disabled}
            aria-label="حذف کارشناس"
            onClick={() => remove(index)}
          >
            <RiDeleteBinLine className="size-4" />
          </Button>
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={add}>
            <RiAddLine className="size-4" /> افزودن کارشناس
          </Button>
          {rows.length > 1 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => onChange(equalizeRows(rows))}
            >
              تقسیم مساوی
            </Button>
          )}
        </div>
        {rows.length > 0 && (
          <span className={error ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
            {error ?? `مجموع سهم‌ها: ${new Intl.NumberFormat('fa-IR').format(total)}٪`}
          </span>
        )}
      </div>
    </div>
  );
}
