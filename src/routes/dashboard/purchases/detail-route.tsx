import { RiArrowRightLine } from '@remixicon/react'
import { Link, useParams } from 'react-router'
import { PurchaseDetail } from '@/components/dashboard/purchases/purchase-detail'
import { Button } from '@/components/ui/button'

export default function PurchaseDetailPage() {
  const id = Number(useParams().purchaseId)

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm" className="-ms-2 h-8 px-2 text-muted-foreground">
          <Link to="/dashboard/purchases" className="gap-1.5">
            <RiArrowRightLine className="size-4" aria-hidden="true" />
            خریدها
          </Link>
        </Button>
        <h1 className="text-lg font-semibold tracking-tight">
          خرید #
          {id.toLocaleString('fa-IR')}
        </h1>
      </div>
      <PurchaseDetail id={id} />
    </div>
  )
}
