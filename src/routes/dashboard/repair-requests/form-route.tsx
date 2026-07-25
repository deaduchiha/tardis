import type { AuthUser } from '@/server/utils/session'
import { RiArrowRightLine } from '@remixicon/react'
import { Link, useNavigate, useParams, useRouteLoaderData } from 'react-router'
import { RepairRequestForm } from '@/components/dashboard/repair-requests/repair-request-form'
import { Button } from '@/components/ui/button'
import { hasPermission, isRole } from '@/constants/permissions'

export default function RepairRequestFormPage() {
  const navigate = useNavigate()
  const params = useParams()
  const requestId = params.requestId ? Number(params.requestId) : undefined
  const loader = useRouteLoaderData('dashboard') as { user?: AuthUser | null } | undefined
  const role = isRole(loader?.user?.role) ? loader.user.role : null
  const canCreate = hasPermission(role, 'page:repair-requests:create')

  if (!canCreate) {
    return (
      <div className="space-y-3" dir="rtl">
        <p className="text-sm text-muted-foreground">
          فقط تکنسین می‌تواند درخواست تعمیر ثبت کند.
        </p>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/repair-requests">بازگشت به لیست</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl space-y-3" dir="rtl">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm" className="-ms-2 h-8 px-2 text-muted-foreground">
          <Link to="/dashboard/repair-requests" className="gap-1.5">
            <RiArrowRightLine className="size-4" />
            لیست
          </Link>
        </Button>
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            {requestId ? `ویرایش #${requestId}` : 'ثبت درخواست'}
          </h1>
        </div>
      </div>

      <RepairRequestForm
        requestId={requestId}
        onSuccess={(id) => {
          navigate(`/dashboard/repair-requests/${id}`)
        }}
      />
    </div>
  )
}
