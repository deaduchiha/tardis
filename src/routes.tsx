import { createHashRouter } from 'react-router'
import DashboardLayout, { dashboardLayoutLoader } from './routes/dashboard/layout'
import DashboardPage from './routes/dashboard/route'
import LoginPage, { loginLoader } from './routes/route'

export const router = createHashRouter([
  {
    path: '/',
    Component: LoginPage,
    loader: loginLoader,
  },
  {
    path: '/dashboard',
    Component: DashboardLayout,
    loader: dashboardLayoutLoader,
    shouldRevalidate: () => true,
    children: [
      {
        index: true,
        Component: DashboardPage,
      },
    ],
  },
])
