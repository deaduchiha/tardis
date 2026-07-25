import type { LucideIcon } from 'lucide-react'
import type { Permission } from '@/constants/permissions'
import {
  Activity,
  BarChart3,
  Box,
  ClipboardList,
  FileText,
  Home,
  Landmark,
  List,
  Settings2,
  Users,
  Wrench,
} from 'lucide-react'

export interface DashboardPage {
  path: string
  Icon: LucideIcon
  label: string
  detailLabel?: string
  permission: Permission
}

/** Sidebar parent with nested leaf pages (always expanded). */
export interface DashboardNavGroup {
  id: string
  label: string
  Icon: LucideIcon
  children: DashboardPage[]
}

export type DashboardNavItem = DashboardPage | DashboardNavGroup

export function isDashboardNavGroup(item: DashboardNavItem): item is DashboardNavGroup {
  return 'children' in item
}

interface DashboardSection {
  id: 'pages' | 'humans' | 'glasses' | 'settings'
  label: string
  items: DashboardNavItem[]
}

export const DASHBOARD_SECTIONS: DashboardSection[] = [
  {
    id: 'pages',
    label: 'صفحات',
    items: [
      {
        path: '/dashboard',
        Icon: Home,
        label: 'خانه',
        permission: 'page:home',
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
        ],
      },
      {
        path: '/dashboard/products',
        Icon: Box,
        label: 'محصولات',
        permission: 'page:products',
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
            permission: 'page:parts',
          },
        ],
      },
      {
        path: '/dashboard/analytics',
        Icon: BarChart3,
        label: 'تحلیل‌ها',
        permission: 'page:analytics',
      },
      {
        path: '/dashboard/banks',
        Icon: Landmark,
        label: 'حساب‌های بانکی',
        permission: 'page:banks',
      },
      {
        path: '/dashboard/settings',
        Icon: Settings2,
        label: 'تنظیمات',
        permission: 'page:settings',
      },
    ],
  },
]

/** Flat list of leaf pages (for home shortcuts, etc.). */
export function flattenDashboardPages(sections = DASHBOARD_SECTIONS): DashboardPage[] {
  return sections.flatMap(section =>
    section.items.flatMap(item =>
      isDashboardNavGroup(item) ? item.children : [item],
    ),
  )
}
