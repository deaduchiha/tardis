import { useQuery } from '@tanstack/react-query';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiClient } from '@/server/api/client';
import { cn } from 'cn';

const NONE = 'none';

interface StaffSelectProps {
  value: number | null;
  onChange: (staffId: number | null) => void;
  disabled?: boolean;
  className?: string;
  noneLabel?: string;
}

/**
 * Picks the responsible staff member (commission owner) from active employees.
 * Needs only invoice access, so accountants can use it too.
 */
export function StaffSelect({
  value,
  onChange,
  disabled,
  className,
  noneLabel = 'بدون کارشناس',
}: StaffSelectProps) {
  const { data } = useQuery(apiClient.employees.options.queryOptions({ input: undefined }));
  const staff = data?.data ?? [];

  return (
    <Select
      value={value != null ? String(value) : NONE}
      onValueChange={(next) => onChange(next === NONE ? null : Number(next))}
      disabled={disabled}
    >
      <SelectTrigger className={cn('w-full', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{noneLabel}</SelectItem>
        {staff.map((person) => (
          <SelectItem key={person.id} value={String(person.id)}>
            {person.firstName} {person.lastName}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
