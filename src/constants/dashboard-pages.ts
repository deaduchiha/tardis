import type { LucideIcon } from 'lucide-react';
import type { Permission } from '@/constants/permissions';
import {
  Activity,
  BarChart3,
  Box,
  ClipboardList,
  FileText,
  Hammer,
  Home,
  Landmark,
  List,
  ScrollText,
  Settings2,
  ShoppingCart,
  Users,
  Wrench,
} from 'lucide-react';

export interface DashboardPage {
  path: string;
  Icon: LucideIcon;
  label: string;
  detailLabel?: string;
  permission: Permission;
}

/** Sidebar parent with nested leaf pages. */
export interface DashboardNavGroup {
  id: string;
  label: string;
  Icon: LucideIcon;
  children: DashboardPage[];
}

export type DashboardNavItem = DashboardPage | DashboardNavGroup;

export function isDashboardNavGroup(item: DashboardNavItem): item is DashboardNavGroup {
  return 'children' in item;
}

export interface DashboardSection {
  id: string;
  label: string;
  items: DashboardNavItem[];
}

/**
 * Navigation grouped by domain for a clearer sidebar scan path.
 * Settings stays last as a system section.
 */
export const DASHBOARD_SECTIONS: DashboardSection[] = [
  {
    id: 'overview',
    label: 'نمای کلی',
    items: [
      {
        path: '/dashboard',
        Icon: Home,
        label: 'خانه',
        permission: 'page:home',
      },
    ],
  },
  {
    id: 'sales',
    label: 'فروش',
    items: [
      {
        path: '/dashboard/customer-club',
        Icon: Users,
        label: 'باشگاه مشتریان',
        permission: 'page:customer-club',
      },
      {
        path: '/dashboard/customers',
        Icon: Users,
        label: 'مشتریان',
        permission: 'page:customers',
      },
      {
        path: '/dashboard/invoices',
        Icon: FileText,
        label: 'فاکتورها',
        permission: 'page:invoices',
      },
      {
        path: '/dashboard/banks',
        Icon: Landmark,
        label: 'حساب‌های بانکی',
        permission: 'page:banks',
      },
      {
        path: '/dashboard/checks',
        Icon: ScrollText,
        label: 'چک‌ها',
        permission: 'page:checks',
      },
    ],
  },
  {
    id: 'payroll',
    label: 'حقوق',
    items: [
      {
        path: '/dashboard/staff',
        Icon: Users,
        label: 'کارمندان',
        permission: 'page:staff',
      },
      {
        path: '/dashboard/payroll',
        Icon: ScrollText,
        label: 'فیش حقوق',
        permission: 'page:payroll',
      },
    ],
  },
  {
    id: 'inventory',
    label: 'انبار',
    items: [
      {
        path: '/dashboard/products',
        Icon: Box,
        label: 'محصولات',
        permission: 'page:products',
      },
      {
        path: '/dashboard/purchases',
        Icon: ShoppingCart,
        label: 'خریدها',
        detailLabel: 'خرید',
        permission: 'page:purchases',
      },
      {
        id: 'parts',
        label: 'قطعات',
        Icon: Wrench,
        children: [
          {
            path: '/dashboard/parts',
            Icon: List,
            label: 'لیست قطعات',
            permission: 'page:parts',
          },
          {
            path: '/dashboard/parts/analytics',
            Icon: BarChart3,
            label: 'تحلیل مصرف',
            permission: 'page:technician-monitor',
          },
        ],
      },
    ],
  },
  {
    id: 'operations',
    label: 'عملیات',
    items: [
      {
        id: 'repair-requests',
        label: 'درخواست‌های تکنسین',
        Icon: ClipboardList,
        children: [
          {
            path: '/dashboard/repair-requests',
            Icon: List,
            label: 'لیست درخواست‌ها',
            permission: 'page:repair-requests',
          },
          {
            path: '/dashboard/repair-requests/new',
            Icon: Wrench,
            label: 'ثبت درخواست',
            permission: 'page:repair-requests:create',
          },
          {
            path: '/dashboard/technicians/monitor',
            Icon: Activity,
            label: 'مانیتور تکنسین',
            permission: 'page:technician-monitor',
          },
          {
            path: '/dashboard/workshop-usages',
            Icon: Hammer,
            label: 'مصرف کارگاه',
            permission: 'page:workshop-usages',
          },
          {
            path: '/dashboard/workshop-usages/new',
            Icon: Wrench,
            label: 'ثبت مصرف',
            permission: 'page:workshop-usages:create',
          },
        ],
      },
      {
        path: '/dashboard/analytics',
        Icon: BarChart3,
        label: 'تحلیل‌ها',
        permission: 'page:analytics',
      },
    ],
  },
  {
    id: 'system',
    label: 'سیستم',
    items: [
      {
        path: '/dashboard/settings',
        Icon: Settings2,
        label: 'تنظیمات',
        permission: 'page:settings',
      },
    ],
  },
];

/** Flat list of leaf pages (for home shortcuts, etc.). */
export function flattenDashboardPages(sections = DASHBOARD_SECTIONS): DashboardPage[] {
  return sections.flatMap((section) =>
    section.items.flatMap((item) => (isDashboardNavGroup(item) ? item.children : [item])),
  );
}
