import type { LoaderFunctionArgs } from 'react-router'
import { createContext, useContext, useEffect } from 'react'
import { Outlet, redirect, useLoaderData } from 'react-router'
import { AppSidebar } from '@/components/dashboard/app-sidebar'
import { Separator } from '@/components/ui/separator'
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { getSession } from '@/lib/auth-client'

export type DashboardSession = Exclude<
  Awaited<ReturnType<typeof dashboardLayoutLoader>>,
  Response
>

const DashboardSessionContext = createContext<DashboardSession | null>(null)

export function useDashboardSession() {
  const ctx = useContext(DashboardSessionContext)
  if (!ctx) {
    throw new Error('useDashboardSession must be used within DashboardLayout')
  }
  return ctx
}

function DashboardLayout() {
  const sessionData = useLoaderData() as DashboardSession

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        getSession().then(({ data }) => {
          if (!data) {
            window.location.replace('/#/')
          }
        })
      }
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => window.removeEventListener('pageshow', handlePageShow)
  }, [])

  return (
    <DashboardSessionContext.Provider value={sessionData}>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <header className="flex h-10 sticky top-0 z-10 bg-background shrink-0 items-center border-b gap-2 px-2">
            <SidebarTrigger className="[-webkit-app-region:no-drag]" />
            <Separator
              orientation="vertical"
              className="data-[orientation=vertical]:h-full"
            />
          </header>

          <main className="p-4">
            <Outlet />
          </main>
        </SidebarInset>
      </SidebarProvider>
    </DashboardSessionContext.Provider>
  )
}

export async function dashboardLayoutLoader(_args: LoaderFunctionArgs) {
  const { data: session } = await getSession()
  if (!session) {
    return redirect('/')
  }

  return { session, user: session.user }
}

export default DashboardLayout
