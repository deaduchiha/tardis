import type { CategoryTotalsData } from './category-totals';
import type { ProductAnalyticsRow } from './types';
import { ArrowLeft, Package, PackageX } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AnalyticsEmptyState, AnalyticsPanel } from './shared';
import { formatRial } from './utils';

export function AnalyticsOverviewDetails({
  products,
  inventory,
  lowStock,
  productsLoading,
  inventoryLoading,
  onSales,
  onInventory,
}: {
  products: ProductAnalyticsRow[];
  inventory: CategoryTotalsData | null;
  lowStock: { id: number; name: string; qty: number }[];
  productsLoading: boolean;
  inventoryLoading: boolean;
  onSales: () => void;
  onInventory: () => void;
}) {
  const top = products.slice(0, 5);
  const largest = top[0]?.soldAmount ?? 0;
  return (
    <div className="grid items-stretch gap-5 xl:grid-cols-3">
      <AnalyticsPanel
        title="محصولات برتر در یک نگاه"
        description="۵ محصول اول بر اساس مبلغ فروش، پیش از تخفیف فاکتور"
        className="xl:col-span-2"
        action={
          <Button size="sm" variant="ghost" onClick={onSales}>
            جزئیات فروش
            <ArrowLeft className="size-3.5" />
          </Button>
        }
      >
        {productsLoading ? (
          <Skeleton className="h-60" />
        ) : !top.length ? (
          <AnalyticsEmptyState message="محصول فروشی در این بازه وجود ندارد." className="h-60" />
        ) : (
          <ul className="space-y-4">
            {top.map((row, index) => (
              <li key={row.id} className="flex items-center gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-medium text-muted-foreground">
                  {formatRial(index + 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <Link
                      className="truncate text-sm font-medium hover:text-primary hover:underline"
                      to={row.id > 0 ? `/dashboard/products/${row.id}` : '/dashboard/invoices'}
                    >
                      {row.name}
                    </Link>
                    <span className="text-sm font-semibold">
                      {formatRial(row.soldAmount)}{' '}
                      <span className="text-xs font-normal text-muted-foreground">تومان</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div
                      className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full rounded-full bg-primary/75"
                        style={{ width: `${largest > 0 ? (row.soldAmount / largest) * 100 : 0}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatRial(row.soldQty)} فروش
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </AnalyticsPanel>
      <AnalyticsPanel
        title="وضعیت فعلی انبار"
        description="مستقل از بازه و فیلترهای فاکتور؛ دسته محصول اعمال می‌شود"
        action={<Package className="size-4 text-muted-foreground" />}
      >
        {inventoryLoading ? (
          <Skeleton className="h-60" />
        ) : (
          <div className="space-y-4">
            <div>
              <p className="mb-1 text-xs text-muted-foreground">ارزش فروش موجودی</p>
              <p className="flex flex-wrap items-baseline gap-2 text-2xl font-semibold">
                {inventory ? formatRial(inventory.total) : '—'}
                <span className="text-xs font-normal text-muted-foreground">تومان</span>
              </p>
              {inventory?.totalCost != null && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  بهای خرید: {formatRial(inventory.totalCost)} ت · سود بالقوه:{' '}
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    {formatRial(inventory.total - inventory.totalCost)} ت
                  </span>
                </p>
              )}
            </div>
            <div className="border-t pt-3">
              <div className="mb-3 flex items-center gap-2 text-xs font-medium">
                <PackageX className="size-4 text-amber-600" />
                <span>نمونه محصولات کم‌موجودی</span>
              </div>
              {lowStock.length ? (
                <ul className="space-y-2">
                  {lowStock.slice(0, 3).map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-3 text-xs">
                      <Link
                        to={`/dashboard/products/${row.id}`}
                        className="truncate text-muted-foreground hover:text-primary hover:underline"
                      >
                        {row.name}
                      </Link>
                      <span
                        className={`shrink-0 ${row.qty <= 0 ? 'text-destructive' : 'text-muted-foreground'}`}
                      >
                        {row.qty <= 0 ? 'ناموجود' : `${formatRial(row.qty)} عدد`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  موردی با موجودی ۳ عدد یا کمتر وجود ندارد.
                </p>
              )}
            </div>
            <Button variant="outline" size="sm" className="w-full" onClick={onInventory}>
              بررسی موجودی و دسته‌ها
              <ArrowLeft className="size-3.5" />
            </Button>
          </div>
        )}
      </AnalyticsPanel>
    </div>
  );
}
