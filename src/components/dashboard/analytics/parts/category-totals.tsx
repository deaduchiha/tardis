import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatRial, getProductCategoryLabel } from './utils'

export interface CategoryTotalsData {
  secondHand: number
  new: number
  accessory: number
  total: number
}

interface AnalyticsCategoryTotalsProps {
  loading?: boolean
  byCategory: CategoryTotalsData | null
}

const CATEGORY_KEYS = ['secondHand', 'new', 'accessory'] as const

export function AnalyticsCategoryTotals({ loading, byCategory }: AnalyticsCategoryTotalsProps) {
  if (loading) {
    return (
      <Card size="sm" className="shadow-sm">
        <CardHeader>
          <CardTitle>ارزش موجودی به تفکیک دسته محصول</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">در حال بارگذاری...</p>
        </CardContent>
      </Card>
    )
  }

  const data = byCategory ?? { secondHand: 0, new: 0, accessory: 0, total: 0 }

  return (
    <Card size="sm" className="shadow-sm">
      <CardHeader>
        <CardTitle>ارزش موجودی به تفکیک دسته محصول</CardTitle>
        <p className="text-xs text-muted-foreground">
          مجموع ارزش فعلی موجودی انبار (قیمت × تعداد یا جمع واحدهای در انبار)
        </p>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-3">
          {CATEGORY_KEYS.map(cat => (
            <div
              key={cat}
              className="rounded-lg border bg-muted/30 p-3 text-right"
            >
              <p className="text-xs font-medium text-muted-foreground">
                {getProductCategoryLabel(cat)}
              </p>
              <p className="mt-1 text-lg font-bold">
                {formatRial(data[cat])}
                {' '}
                <span className="text-[10px] text-muted-foreground">تومان</span>
              </p>
            </div>
          ))}
        </div>
        <div className="mt-3 border-t pt-3 text-right">
          <p className="text-xs text-muted-foreground">جمع کل</p>
          <p className="text-xl font-bold">
            {formatRial(data.total)}
            {' '}
            <span className="text-[10px] text-muted-foreground">تومان</span>
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
