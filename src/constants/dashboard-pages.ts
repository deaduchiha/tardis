import type { RemixiconComponentType } from '@remixicon/react'
import type { Permission } from '@/constants/permissions'
import {
  RiBankLine,
  RiBillLine,
  RiBox3Line,
  RiHome9Line,
  RiLineChartLine,
  RiSettings2Fill,
  RiUser3Fill,
} from '@remixicon/react'

export interface DashboardPage {
  path: string
  Icon: RemixiconComponentType
  label: string
  detailLabel?: string
  permission: Permission
}

interface DashboardSection {
  id: 'pages' | 'humans' | 'glasses' | 'settings'
  label: string
  items: DashboardPage[]
}

export const DASHBOARD_SECTIONS: DashboardSection[] = [
  {
    id: 'pages',
    label: 'صفحات',
    items: [
      {
        path: '/dashboard',
        Icon: RiHome9Line,
        label: 'خانه',
        permission: 'page:home',
      },
      {
        path: '/dashboard/customers',
        Icon: RiUser3Fill,
        label: 'مشتریان',
        permission: 'page:customers',
      },
      {
        path: '/dashboard/invoices',
        Icon: RiBillLine,
        label: 'فاکتورها',
        permission: 'page:invoices',
      },
      {
        path: '/dashboard/products',
        Icon: RiBox3Line,
        label: 'محصولات',
        permission: 'page:products',
      },
      {
        path: '/dashboard/analytics',
        Icon: RiLineChartLine,
        label: 'تحلیل‌ها',
        permission: 'page:analytics',
      },
      {
        path: '/dashboard/banks',
        Icon: RiBankLine,
        label: 'حساب‌های بانکی',
        permission: 'page:banks',
      },
      {
        path: '/dashboard/settings',
        Icon: RiSettings2Fill,
        label: 'تنظیمات',
        permission: 'page:settings',
      },
    ],
  },
]
