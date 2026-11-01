import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AsyncCombobox, useDebounced } from '@/components/async-combobox';
import { apiClient } from '@/server/api/client';

export function PartPicker({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  onClosed,
}: {
  id?: string;
  value: { id: number; name: string } | null;
  onChange: (value: { id: number; name: string }) => void;
  invalid?: boolean;
  describedBy?: string;
  onClosed?: () => void;
}) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const { data, isFetching } = useQuery({
    ...apiClient.parts.getParts.queryOptions({
      input: {
        page: 1,
        pageSize: 30,
        sort: { field: 'id', direction: 'desc' },
        ...(q ? { search: q } : {}),
      },
    }),
    staleTime: 10_000,
  });
  return (
    <AsyncCombobox
      id={id}
      selectedLabel={value?.name ?? null}
      placeholder="انتخاب قطعه"
      search={search}
      onSearchChange={setSearch}
      items={data?.data ?? []}
      loading={isFetching}
      getKey={(p) => p.id}
      renderItem={(p) => p.name}
      onSelect={onChange}
      invalid={invalid}
      describedBy={describedBy}
      onClosed={onClosed}
    />
  );
}

export function JobPicker({
  id,
  value,
  onChange,
  invalid,
  describedBy,
  onClosed,
}: {
  id?: string;
  value: { id: number; label: string } | null;
  onChange: (value: { id: number; label: string }) => void;
  invalid?: boolean;
  describedBy?: string;
  onClosed?: () => void;
}) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const { data, isFetching } = useQuery({
    ...apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 30,
        sort: { field: 'id', direction: 'desc' },
        ...(q ? { search: q } : {}),
        filters: {
          type: { in: ['service', 'repair'] },
          status: { ne: 'canceled' },
          repairIsConsumable: { eq: false },
        },
      },
    }),
    staleTime: 10_000,
  });
  const items = (data?.data ?? []).map((i) => ({
    id: i.id,
    label: `#${i.id} · ${i.customer?.name ?? 'بدون مشتری'} · ${i.description ?? ''}`,
  }));
  return (
    <AsyncCombobox
      id={id}
      selectedLabel={value?.label ?? null}
      placeholder="انتخاب فاکتور سرویس / تعمیر"
      search={search}
      onSearchChange={setSearch}
      items={items}
      loading={isFetching}
      getKey={(p) => p.id}
      renderItem={(p) => p.label}
      onSelect={onChange}
      invalid={invalid}
      describedBy={describedBy}
      onClosed={onClosed}
    />
  );
}
