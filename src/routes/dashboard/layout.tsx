import type { LoaderFunctionArgs } from 'react-router'

// import { useEffect, useState } from 'react'
// import { Link, } from 'react-router'
import { Outlet } from 'react-router'
// import { toast } from 'sonner'
import { AppSidebar } from '@/components/dashboard/app-sidebar'
// import {
//   AlertDialog,
//   AlertDialogAction,
//   AlertDialogCancel,
//   AlertDialogContent,
//   AlertDialogDescription,
//   AlertDialogFooter,
//   AlertDialogHeader,
//   AlertDialogTitle,
// } from '@/components/ui/alert-dialog'
import { Separator } from '@/components/ui/separator'
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { userContext } from '@/middlewares/auth-middleware'
// import { api } from '@/server/api/client'

function DashboardLayout() {
  // const [showCurrenciesUpdatePrompt, setShowCurrenciesUpdatePrompt] = useState(false)

  // useEffect(() => {
  //   if (typeof window === 'undefined')
  //     return

  //   // Only ask once per app session
  //   if (sessionStorage.getItem('askedCurrenciesUpdate') === 'true')
  //     return

  //   // Only when we appear to be online
  //   if (!navigator.onLine)
  //     return

  //   sessionStorage.setItem('askedCurrenciesUpdate', 'true')
  //   // eslint-disable-next-line react-hooks-extra/no-direct-set-state-in-use-effect
  //   setShowCurrenciesUpdatePrompt(true)
  // }, [])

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
            <h1 className="text-sm">داشبورد مدیریتی فروشگاه استوک استور</h1>
          </header>

          <main className="p-4">
            <Outlet />
          </main>

          {/* <AlertDialog open={showCurrenciesUpdatePrompt} onOpenChange={setShowCurrenciesUpdatePrompt}>
            <AlertDialogContent size="sm" dir="rtl">
              <AlertDialogHeader>
                <AlertDialogTitle>به‌روزرسانی قیمت ارزها</AlertDialogTitle>
                <AlertDialogDescription>
                  سیستم به اینترنت متصل است. آیا می‌خواهید قیمت ارزها (دلار، یورو، درهم و تومان) را به‌صورت خودکار از tgju به‌روزرسانی کنید؟
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogAction
                  onClick={async () => {
                    try {
                      toast.loading('در حال به‌روزرسانی قیمت ارزها...', { id: 'currencies-update' })
                      await api.currencies.updateCurrenciesFromTGJU({})
                      toast.success('قیمت ارزها با موفقیت به‌روزرسانی شد', { id: 'currencies-update' })
                      setShowCurrenciesUpdatePrompt(false)
                    }
                    catch (_error) {
                      toast.error('خطا در دریافت قیمت ارزها')
                    }
                  }}
                // disabled={isPending}
                >
                  بله، به‌روزرسانی کن
                </AlertDialogAction>
                <AlertDialogCancel
                  // disabled={isPending}
                >
                  بعداً
                </AlertDialogCancel>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog> */}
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
