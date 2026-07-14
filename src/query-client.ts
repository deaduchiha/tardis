import type { CommonORPCErrorCode } from '@orpc/client'
import type { UseFormReturn } from 'react-hook-form'
import { ORPCError } from '@orpc/client'
import { MutationCache, QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { apiClient } from '@/server/api/client'

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError(error, _variables, _context, mutation) {
      if (mutation.meta?.form) {
        const form = mutation.meta.form
        if (error instanceof ORPCError) {
          const e = error as ORPCError<CommonORPCErrorCode, { fieldErrors?: Record<string, string[]>, message?: string }>
          if (e.code as string === 'INPUT_VALIDATION_FAILED' && e?.data?.fieldErrors && typeof e?.data?.fieldErrors === 'object') {
            Object.keys(e.data.fieldErrors).forEach((key, i) => {
              form!.setError(key, {
                message: e.data.fieldErrors?.[key]?.[0],
              }, {
                shouldFocus: i === 0,
              })
            })
          }
          else if (e.message) {
            form!.setError('root', {
              message: e.message,
            })
          }
        }
        else
          if (error?.message) {
            toast(error.message)
          }
      }
    },
  }),
})

/** Drop cached user/session queries after login or logout. */
export function resetAuthSessionCache() {
  queryClient.removeQueries({ queryKey: apiClient.user.key() })
}

declare module '@tanstack/react-query' {

  interface Register {
    mutationMeta: {
      form?: UseFormReturn<any>
    }
  }
}
