import type { RequestHeadersPluginContext } from '@orpc/server/plugins';
import type { Permission } from '@/constants/permissions';
import type { AuthUser } from '@/server/utils/session';
import { ORPCError } from '@orpc/server';
import { hasPermission } from '@/constants/permissions';
import { getUserByToken } from '@/server/utils/session';
import { server } from './server';

/**
 * Authentication middleware that requires a valid session token
 * Adds the authenticated user to the context
 */

export const authMiddleware = server
  .$context<{ user?: AuthUser } & RequestHeadersPluginContext>()
  .use(async ({ context, next }) => {
    const token = context.reqHeaders?.get('Authorization')?.replace('Bearer ', '');

    if (!token) {
      throw new ORPCError('UNAUTHORIZED', {
        message: 'Authentication token is required',
      });
    }
    const user = await getUserByToken(token);

    if (!user) {
      throw new ORPCError('UNAUTHORIZED', {
        message: 'Invalid or expired token',
      });
    }

    return next({
      context: {
        user,
      },
    });
  });

/**
 * Requires auth + a specific permission from `src/constants/permissions.ts`.
 * Use in place of `authMiddleware` on role-gated procedures.
 */
export function requirePermission(permission: Permission) {
  return authMiddleware.use(async ({ context, next }) => {
    if (!hasPermission(context.user?.role, permission)) {
      throw new ORPCError('FORBIDDEN', {
        message: 'شما دسترسی به این بخش را ندارید',
      });
    }
    return next();
  });
}
