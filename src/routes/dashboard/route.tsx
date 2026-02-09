import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { deleteSession } from '@/lib/auth-client'
import { useDashboardSession } from './layout'

function DashboardPage() {
  const navigate = useNavigate()
  const { user } = useDashboardSession()

  const handleSignOut = async () => {
    await deleteSession()
    navigate('/')
  }

  return (
    <div className="flex min-h-svh flex-col p-6">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">داشبورد</h1>
          <Button variant="outline" onClick={handleSignOut}>
            خروج
          </Button>
        </div>
        <div className="rounded-lg border p-4">
          <h2 className="mb-2 font-semibold">اطلاعات کاربر</h2>
          <p className="text-muted-foreground">
            {user?.name}
            {' — '}
            {user?.email}
          </p>
        </div>
        <Link to="/">
          <Button variant="link">بازگشت به صفحه ورود</Button>
        </Link>
      </div>
    </div>
  )
}

export default DashboardPage
