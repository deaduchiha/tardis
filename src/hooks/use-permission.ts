import type { Permission } from '@/constants/permissions'
import { useRouteLoaderData } from 'react-router'
import { hasPermission, isRole } from '@/constants/permissions'

/**
 * Client-side permission check for hiding UI (buttons, nav).
 * Always enforce the same permission on the server with `requirePermission`.
 */
export function usePermission(permission: Permission): boolean {
  const data = useRouteLoaderData('dashboard') as { user?: { role?: string } } | undefined
  const role = isRole(data?.user?.role) ? data.user.role : null
  return hasPermission(role, permission)
}
