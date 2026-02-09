import { Link } from 'react-router'
import { Button } from '@/components/ui/button'

function DashboardPage() {
  return (
    <div className="flex min-h-svh flex-col p-6">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">داشبورد</h1>

        </div>
        <div className="rounded-lg border p-4">
          <h2 className="mb-2 font-semibold">اطلاعات کاربر</h2>
          {/* <p className="text-muted-foreground">
            {user?.name}
            {' — '}
            {user?.email}
          </p> */}
        </div>
        <Link to="/">
          <Button variant="link">بازگشت به صفحه ورود</Button>
        </Link>
      </div>
    </div>
  )
}

export default DashboardPage
