import type { CommonORPCErrorCode } from '@orpc/client';
import type { UseFormReturn } from 'react-hook-form';
import { ORPCError } from '@orpc/client';
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  formatNetworkError,
  isLikelyNetworkError,
  logClientNetworkError,
} from '@/lib/network-error';
import { removeAuthToken } from '@/lib/auth';
import { isUnauthorized, shouldRetryQuery } from '@/lib/auth-error';
import { apiClient, resolveApiBaseUrl } from '@/server/api/client';

/** The token stopped working mid-session (password reset, user removed, restore): back to login. */
function sendToLogin() {
  removeAuthToken();
  window.location.hash = '#/login';
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: shouldRetryQuery } },
  queryCache: new QueryCache({
    onError(error) {
      if (isUnauthorized(error)) sendToLogin();
    },
  }),
  mutationCache: new MutationCache({
    onError(error, _variables, _context, mutation) {
      if (isUnauthorized(error)) {
        sendToLogin();
        return;
      }
      if (mutation.meta?.form) {
        const form = mutation.meta.form;
        if (error instanceof ORPCError) {
          const e = error as ORPCError<
            CommonORPCErrorCode,
            { fieldErrors?: Record<string, string[]>; message?: string }
          >;
          if (
            (e.code as string) === 'INPUT_VALIDATION_FAILED' &&
            e?.data?.fieldErrors &&
            typeof e?.data?.fieldErrors === 'object'
          ) {
            Object.keys(e.data.fieldErrors).forEach((key, i) => {
              form!.setError(
                key,
                {
                  message: e.data.fieldErrors?.[key]?.[0],
                },
                {
                  shouldFocus: i === 0,
                },
              );
            });
          } else if (e.message) {
            form!.setError('root', {
              message: e.message,
            });
          }
        } else if (error?.message) {
          void (async () => {
            const baseUrl = await resolveApiBaseUrl().catch(() => '');
            const message = isLikelyNetworkError(error)
              ? formatNetworkError(error, baseUrl)
              : error.message;
            void logClientNetworkError({
              message: error.message,
              apiBaseUrl: baseUrl,
              context: 'mutation',
            });
            toast.error(message);
          })();
        }
      }
    },
  }),
});

/** Drop cached user/session queries after login or logout. */
export function resetAuthSessionCache() {
  queryClient.removeQueries({ queryKey: apiClient.user.key() });
}

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: {
      form?: UseFormReturn<any>;
    };
  }
}
