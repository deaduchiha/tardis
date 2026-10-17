import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AsyncCombobox, useDebounced } from '@/components/async-combobox';
import { apiClient } from '@/server/api/client';

export function PartPicker({
  value,
  onChange,
}: {
  value: { id: number; name: string } | null;
  onChange: (value: { id: number; name: string }) => void;
}) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const { data, isFetching } = useQuery(
    apiClient.parts.getParts.queryOptions({ input: { page: 1, pageSize: 30, search: q } }),
  );
  return (
    <AsyncCombobox
      selectedLabel={value?.name ?? null}
      placeholder="انتخاب قطعه"
      search={search}
      onSearchChange={setSearch}
      items={data?.data ?? []}
      loading={isFetching}
      getKey={(p) => p.id}
      renderItem={(p) => p.name}
      onSelect={onChange}
    />
  );
}

export function JobPicker({
  value,
  onChange,
}: {
  value: { id: number; label: string } | null;
  onChange: (value: { id: number; label: string }) => void;
}) {
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const { data, isFetching } = useQuery(
    apiClient.invoices.getInvoices.queryOptions({
      input: {
        page: 1,
        pageSize: 30,
        search: q,
        filters: {
          type: { in: ['service', 'repair'] },
          status: { ne: 'canceled' },
          repairIsConsumable: { eq: false },
        },
      },
    }),
  );
  const items = (data?.data ?? []).map((i) => ({
    id: i.id,
    label: `#${i.id} · ${i.customer?.name ?? 'بدون مشتری'} · ${i.description ?? ''}`,
  }));
  return (
    <AsyncCombobox
      selectedLabel={value?.label ?? null}
      placeholder="انتخاب فاکتور سرویس / تعمیر"
      search={search}
      onSearchChange={setSearch}
      items={items}
      loading={isFetching}
      getKey={(p) => p.id}
      renderItem={(p) => p.label}
      onSelect={onChange}
    />
  );
}
