import type { MiddlewareFunction } from 'react-router';
import type { AuthUser } from '@/server/utils/session';
import { createContext, redirect } from 'react-router';
import { canAccessPath, isRole } from '@/constants/permissions';
import { getAuthToken } from '@/lib/auth';
import { isUnauthorized } from '@/lib/auth-error';
import { queryClient } from '@/query-client';
import { apiClient } from '@/server/api/client';

export const userContext = createContext<AuthUser | null>(null);

function pathnameFromRequest(request: Request): string {
  const url = new URL(request.url);
  if (url.hash.startsWith('#/')) return url.hash.slice(1).split('?')[0] || '/';

  // Hash router: client navigations may leave pathname as `/` with the real
  // route in window.location.hash
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#/'))
    return window.location.hash.slice(1).split('?')[0] || '/';

  return url.pathname || '/';
}

export const authMiddleware: MiddlewareFunction = async ({ context, request }, next) => {
  const config = await window.electronAPI?.getAppConfig().catch(() => null);
  if (config && !config.setupCompleted) throw redirect('/setup');

  const token = getAuthToken();

  if (!token) throw redirect('/login');

  const userProfile = await queryClient
    // No retries: each request already searches the network for the host, so retrying only stalls the startup screen
    .fetchQuery(apiClient.user.me.queryOptions({ staleTime: 0, retry: false }))
    .catch((err) => {
      // Only a rejected token means "log in again"; a network drop must keep the session
      if (isUnauthorized(err)) throw redirect('/login');
      throw err;
    });

  const user = userProfile.user;
  context.set(userContext, user);

  const role = isRole(user.role) ? user.role : null;
  const pathname = pathnameFromRequest(request);
  if (!canAccessPath(role, pathname)) throw redirect('/dashboard');

  return next();
};
