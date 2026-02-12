import type { RemixiconComponentType } from '@remixicon/react'
import {
  RiBankLine,
  RiBillLine,
  RiBox3Line,
  RiHome9Line,
  RiLineChartLine,
  RiSettings2Fill,
  RiUser3Fill,
} from '@remixicon/react'

interface DashboardPage {
  path: string
  Icon: RemixiconComponentType
  label: string
  detailLabel?: string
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
      },
      {
        path: '/dashboard/customers',
        Icon: RiUser3Fill,
        label: 'مشتریان',
      },
      {
        path: '/dashboard/invoices',
        Icon: RiBillLine,
        label: 'فاکتورها',
      },
      {
        path: '/dashboard/products',
        Icon: RiBox3Line,
        label: 'محصولات',
      },
      {
        path: '/dashboard/analytics',
        Icon: RiLineChartLine,
        label: 'تحلیل‌ها',
      },
      {
        path: '/dashboard/banks',
        Icon: RiBankLine,
        label: 'حساب‌های بانکی',
      },
      {
        path: '/dashboard/settings',
        Icon: RiSettings2Fill,
        label: 'تنظیمات',
      },
    ],
  },

]
