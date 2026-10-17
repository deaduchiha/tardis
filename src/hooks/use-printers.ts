import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/server/api/client';

/** Printers connected to the host (all PCs print through the host). */
export function usePrinters() {
  const query = useQuery({
    ...apiClient.printers.list.queryOptions(),
    staleTime: 60_000,
  });

  return {
    printers: query.data?.printers ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
