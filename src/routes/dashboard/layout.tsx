import type { LoaderFunctionArgs } from 'react-router'
import { useEffect } from 'react'
import { Outlet } from 'react-router'
import { ConnectionBanner } from '@/components/connection-banner'
import { AppSidebar } from '@/components/dashboard/app-sidebar'
import { Separator } from '@/components/ui/separator'
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useBranding } from '@/hooks/use-branding'
import { userContext } from '@/middlewares/auth-middleware'

function DashboardLayout() {
  const { displayName, logoSrc } = useBranding()

  useEffect(() => {
    document.title = displayName
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    link.href = logoSrc
  }, [displayName, logoSrc])

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12 sticky top-0 z-10 bg-background">
            <div className="flex items-center gap-2">
              <SidebarTrigger className="-me-1 [-webkit-app-region:no-drag]" />
              <Separator
                orientation="vertical"
                className="me-2 data-[orientation=vertical]:h-4"
              />
              <h1 className="text-sm">
                داشبورد مدیریتی
                {' '}
                {displayName}
              </h1>
            </div>
          </header>

          <ConnectionBanner />

          <main className="p-4">
            <Outlet />
          </main>

        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

DashboardLayout.loader = ({ context }: LoaderFunctionArgs) => {
  const user = context.get(userContext)
  return { user }
}

export default DashboardLayout
