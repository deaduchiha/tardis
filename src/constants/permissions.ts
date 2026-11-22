export const ROLES = ['sudo', 'admin', 'accountant', 'technician'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = {
  'page:customer-club': ['sudo', 'admin', 'accountant'],
  'api:customer-club:admin': ['sudo', 'admin'],
  'page:home': ['sudo', 'admin', 'accountant', 'technician'],
  'page:customers': ['sudo', 'admin', 'accountant'],
  /** Reading customers — technicians pick the customer on their repair requests */
  'api:customers:read': ['sudo', 'admin', 'accountant', 'technician'],
  'page:invoices': ['sudo', 'admin', 'accountant'],
  /** خریدها: ثبت خرید، پرداخت به تأمین‌کننده و گزارش خرید */
  'api:purchases:void-payment': ['sudo', 'admin'],
  'page:purchases': ['sudo', 'admin', 'accountant'],
  'page:products': ['sudo', 'admin', 'accountant', 'technician'],
  /** تعریف، ویرایش و حذف محصول — تکنسین فقط مشاهده می‌کند */
  'page:products:write': ['sudo', 'admin', 'accountant'],
  'page:parts': ['sudo', 'admin', 'accountant', 'technician'],
  /** تعریف، ویرایش و حذف قطعه — تکنسین فقط مشاهده می‌کند */
  'page:parts:write': ['sudo', 'admin', 'accountant', 'technician'],
  'page:repair-requests': ['sudo', 'admin', 'accountant', 'technician'],
  /** ثبت درخواست تعمیر — فقط تکنسین */
  'page:repair-requests:create': ['technician'],
  /** مصرف کارگاه (کاهش موجودی قطعه بدون فاکتور) */
  'page:workshop-usages': ['sudo', 'admin', 'accountant', 'technician'],
  'page:workshop-usages:create': ['sudo', 'admin', 'technician'],
  /** ابطال مصرف کارگاه و بازگرداندن موجودی — فقط ادمین */
  'api:workshop-usages:void': ['sudo', 'admin'],
  /** مانیتور فعالیت تکنسین و مصرف قطعات — ادمین */
  'page:technician-monitor': ['sudo', 'admin'],
  'page:analytics': ['sudo', 'admin'],
  'page:banks': ['sudo', 'admin'],
  /** ثبت و مدیریت چک‌ها — ادمین و حسابدار */
  'page:checks': ['sudo', 'admin', 'accountant'],
  'page:settings': ['sudo', 'admin', 'accountant'],
  /** کارمندان و طرح حقوق — ادمین */
  'page:staff': ['sudo', 'admin'],
  /** فیش‌های حقوق و پورسانت — ادمین و حسابدار */
  'page:payroll': ['sudo', 'admin', 'accountant'],
  /** پرداخت و چاپ فیش حقوق */
  'api:payroll:pay': ['sudo', 'admin', 'accountant'],
  /** باطل کردن فیش یا پرداخت حقوق */
  'api:payroll:void': ['sudo', 'admin'],
  /** عیب‌یابی چاپ و لاگ‌های محلی — فقط sudo */
  'page:diagnostics': ['sudo'],
  'api:analytics': ['sudo', 'admin'],
  'api:technician-monitor': ['sudo', 'admin'],
  'api:diagnostics': ['sudo'],
  /** Print invoices on the host's printer */
  'api:print': ['sudo', 'admin', 'accountant'],
  /** Choose the host printer and edit shared receipt text */
  'api:print:settings': ['sudo', 'admin'],
  /** Bank list/detail — needed by invoice / repair-request forms */
  'api:banks:read': ['sudo', 'admin', 'accountant', 'technician'],
  'api:banks:write': ['sudo', 'admin'],
  'api:currencies': ['sudo', 'admin'],
  'api:backup': ['sudo', 'admin'],
  /** Link/unlink the shop with the online dashboard */
  'api:shop-sync': ['sudo', 'admin'],
  /** Dangerous restore — sudo only */
  'api:backup:restore': ['sudo'],
  'api:users:write': ['sudo', 'admin'],
  /** Any authenticated user may change their own password */
  'api:users:password': ['sudo', 'admin', 'accountant', 'technician'],
  /** Accept/reject technician repair requests */
  'api:repair-requests:review': ['sudo', 'admin', 'accountant'],
  /** Host/client mode and bind settings — sudo only */
  'api:system:mode': ['sudo'],
  /** Set/test remote host URL — sudo only */
  'api:system:connection': ['sudo'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

/** Longest-prefix match: `/dashboard/invoices/new` → `page:invoices` */
export const PATH_PERMISSIONS: ReadonlyArray<{
  path: string;
  permission: Permission;
}> = [
  { path: '/dashboard/analytics', permission: 'page:analytics' },
  { path: '/dashboard/technicians', permission: 'page:technician-monitor' },
  { path: '/dashboard/workshop-usages', permission: 'page:workshop-usages' },
  { path: '/dashboard/banks', permission: 'page:banks' },
  { path: '/dashboard/checks', permission: 'page:checks' },
  { path: '/dashboard/staff', permission: 'page:staff' },
  { path: '/dashboard/payroll', permission: 'page:payroll' },
  { path: '/dashboard/settings', permission: 'page:settings' },
  { path: '/dashboard/customer-club', permission: 'page:customer-club' },
  { path: '/dashboard/customers', permission: 'page:customers' },
  { path: '/dashboard/invoices', permission: 'page:invoices' },
  { path: '/dashboard/purchases', permission: 'page:purchases' },
  { path: '/dashboard/products', permission: 'page:products' },
  { path: '/dashboard/parts/analytics', permission: 'page:technician-monitor' },
  { path: '/dashboard/parts', permission: 'page:parts' },
  { path: '/dashboard/repair-requests', permission: 'page:repair-requests' },
  { path: '/dashboard', permission: 'page:home' },
];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export function getRoleLabel(role: string | null | undefined): string {
  if (role === 'sudo') return 'مدیر';
  if (role === 'admin') return 'ادمین';
  if (role === 'accountant') return 'حسابدار';
  if (role === 'technician') return 'تکنسین';
  return role ?? 'کاربر';
}

export function hasPermission(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/** Roles the actor is allowed to assign when creating users. */
export function assignableRoles(actorRole: Role | null | undefined): Role[] {
  if (actorRole === 'sudo') return ['sudo', 'admin', 'accountant', 'technician'];
  if (actorRole === 'admin') return ['admin', 'accountant', 'technician'];
  return [];
}

export function permissionForPath(pathname: string): Permission | null {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  for (const entry of PATH_PERMISSIONS) {
    if (normalized === entry.path || normalized.startsWith(`${entry.path}/`))
      return entry.permission;
  }
  return null;
}

export function canAccessPath(role: Role | null | undefined, pathname: string): boolean {
  const permission = permissionForPath(pathname);
  if (!permission) return true;
  return hasPermission(role, permission);
}
