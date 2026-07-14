export const ROLES = ['admin', 'accountant'] as const
export type Role = (typeof ROLES)[number]

export const PERMISSIONS = {
  'page:home': ['admin', 'accountant'],
  'page:customers': ['admin', 'accountant'],
  'page:invoices': ['admin', 'accountant'],
  'page:products': ['admin', 'accountant'],
  'page:analytics': ['admin'],
  'page:banks': ['admin'],
  'page:settings': ['admin', 'accountant'],
  'api:analytics': ['admin'],
  /** Bank list/detail — needed by invoice forms for accountants */
  'api:banks:read': ['admin', 'accountant'],
  'api:banks:write': ['admin'],
  'api:currencies': ['admin'],
  'api:backup': ['admin'],
  'api:users:write': ['admin'],
  /** Any authenticated user may change their own password */
  'api:users:password': ['admin', 'accountant'],
} as const satisfies Record<string, readonly Role[]>

export type Permission = keyof typeof PERMISSIONS

/** Longest-prefix match: `/dashboard/invoices/new` → `page:invoices` */
export const PATH_PERMISSIONS: ReadonlyArray<{
  path: string
  permission: Permission
}> = [
  { path: '/dashboard/analytics', permission: 'page:analytics' },
  { path: '/dashboard/banks', permission: 'page:banks' },
  { path: '/dashboard/settings', permission: 'page:settings' },
  { path: '/dashboard/customers', permission: 'page:customers' },
  { path: '/dashboard/invoices', permission: 'page:invoices' },
  { path: '/dashboard/products', permission: 'page:products' },
  { path: '/dashboard', permission: 'page:home' },
]

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}

export function getRoleLabel(role: string | null | undefined): string {
  if (role === 'admin')
    return 'ادمین'
  if (role === 'accountant')
    return 'حسابدار'
  return role ?? 'کاربر'
}

export function hasPermission(
  role: Role | null | undefined,
  permission: Permission,
): boolean {
  if (!role)
    return false
  return (PERMISSIONS[permission] as readonly Role[]).includes(role)
}

export function permissionForPath(pathname: string): Permission | null {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  for (const entry of PATH_PERMISSIONS) {
    if (normalized === entry.path || normalized.startsWith(`${entry.path}/`))
      return entry.permission
  }
  return null
}

export function canAccessPath(
  role: Role | null | undefined,
  pathname: string,
): boolean {
  const permission = permissionForPath(pathname)
  if (!permission)
    return true
  return hasPermission(role, permission)
}
