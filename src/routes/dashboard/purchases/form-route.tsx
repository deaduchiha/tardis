import { RiArrowRightLine } from '@remixicon/react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { PurchaseForm } from '@/components/dashboard/purchases/purchase-form'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { apiClient } from '@/server/api/client'

export default function PurchaseFormPage() {
  const navigate = useNavigate()
  const params = useParams()
  const [search] = useSearchParams()
  const editId = params.purchaseId ? Number(params.purchaseId) : undefined
  const fromId = !editId && search.get('from') ? Number(search.get('from')) : undefined
  const sourceId = editId ?? fromId

  const { data: source, isLoading, isError, error } = useQuery({
    ...apiClient.purchases.get.queryOptions({ input: { id: sourceId ?? 0 } }),
    enabled: sourceId != null,
  })

  const title = editId
    ? `ویرایش خرید #${editId.toLocaleString('fa-IR')}`
    : fromId ? `خرید جدید (تکرار خرید #${fromId.toLocaleString('fa-IR')})` : 'خرید جدید'

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm" className="-ms-2 h-8 px-2 text-muted-foreground">
          <Link to="/dashboard/purchases" className="gap-1.5">
            <RiArrowRightLine className="size-4" aria-hidden="true" />
            خریدها
          </Link>
        </Button>
        <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      </div>

      {sourceId != null && isLoading
        ? <Skeleton className="h-96 w-full" />
        : isError
          ? <p role="alert" className="text-sm text-destructive">{(error as Error).message}</p>
          : source?.status === 'canceled' && editId
            ? <p role="alert" className="text-sm text-destructive">خرید لغوشده قابل ویرایش نیست.</p>
            : (
                <PurchaseForm
                  key={sourceId ?? 'new'}
                  purchase={editId ? source : undefined}
                  repeatFrom={fromId ? source : undefined}
                  onSaved={(id, next) => {
                    if (next === 'view')
                      navigate(`/dashboard/purchases/${id}`)
                  }}
                />
              )}
    </div>
  )
}
