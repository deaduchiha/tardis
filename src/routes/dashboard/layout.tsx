import type { LoaderFunctionArgs } from 'react-router'
import { Outlet } from 'react-router'
import { ConnectionBanner } from '@/components/connection-banner'
import { AppSidebar } from '@/components/dashboard/app-sidebar'
import { Separator } from '@/components/ui/separator'
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { userContext } from '@/middlewares/auth-middleware'

function DashboardLayout() {
  return (
    <>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <header className="flex h-10 sticky top-0 z-10 bg-background shrink-0 items-center border-b gap-2 px-2">
            <SidebarTrigger className="[-webkit-app-region:no-drag]" />
            <Separator
              orientation="vertical"
              className="data-[orientation=vertical]:h-full"
            />
            <h1 className="text-sm">داشبورد مدیریتی فروشگاه تاردیس</h1>
          </header>

          <ConnectionBanner />

          <main className="p-4">
            <Outlet />
          </main>

        </SidebarInset>
      </SidebarProvider>
    </>
  )
}

DashboardLayout.loader = ({ context }: LoaderFunctionArgs) => {
  const user = context.get(userContext)
  return { user }
}

export default DashboardLayout
