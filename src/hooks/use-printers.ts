import { useQuery } from '@tanstack/react-query'
import { localApiClient } from '@/server/api/client'

export function usePrinters() {
  const query = useQuery({
    ...localApiClient.printers.list.queryOptions(),
    staleTime: 60_000,
  })

  return {
    printers: query.data?.printers ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
  }
}
