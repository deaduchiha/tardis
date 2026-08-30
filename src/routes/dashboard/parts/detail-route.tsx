import type { OnChangeFn, PaginationState } from '@tanstack/react-table'
import type { PartItemRow } from '@/components/dashboard/parts/part-item-form'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { formatRial } from '@/components/dashboard/analytics/parts/utils'
import { PartItemForm } from '@/components/dashboard/parts/part-item-form'
import { PartItemsTable } from '@/components/dashboard/parts/part-items-table'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { usePermission } from '@/hooks/use-permission'
import { apiClient } from '@/server/api/client'

function PartDetailPage() {
  const canWrite = usePermission('page:parts:write')
  const params = useParams()
  const partId = params.partId ? Number(params.partId) : undefined

  const { data: partData, isLoading, refetch: refetchPart } = useQuery(
    partId
      ? apiClient.parts.getPart.queryOptions({
          input: { id: partId },
        })
      : {
          queryKey: ['parts', 'detail', 'invalid'],
          queryFn: async () => undefined,
          enabled: false,
        },
  )

  const part = partData?.part

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editItem, setEditItem] = useState<PartItemRow | null>(null)

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const {
    data: itemsData,
    isLoading: isLoadingItems,
    refetch: refetchItems,
  } = useQuery(
    partId
      ? apiClient.parts.getPartItems.queryOptions({
          input: {
            partId,
            search: debouncedSearch || undefined,
            page,
            pageSize,
          },
        })
      : {
          queryKey: ['parts', 'items', 'invalid'],
          queryFn: async () => undefined,
          enabled: false,
        },
  )

  const deleteMutation = useMutation(
    apiClient.parts.deletePartItem.mutationOptions({
      onSuccess() {
        toast.success('زیرقطعه حذف شد')
        refetchItems()
        refetchPart()
      },
      onError(err: { message?: string }) {
        toast.error(err.message ?? 'خطا در حذف زیرقطعه')
      },
    }),
  )

  const tablePagination: PaginationState = {
    pageIndex: page - 1,
    pageSize,
  }

  const handleTablePaginationChange: OnChangeFn<PaginationState> = (updaterOrValue) => {
    const next = typeof updaterOrValue === 'function'
      ? updaterOrValue(tablePagination)
      : updaterOrValue
    setPage(next.pageIndex + 1)
    setPageSize(next.pageSize)
  }

  if (!partId || Number.isNaN(partId)) {
    return (
      <Card className="border border-border/60 shadow-none ring-0">
        <CardContent className="p-6 text-sm text-muted-foreground">
          شناسه قطعه نامعتبر است.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/parts">
            <ArrowRight className="size-4" />
            بازگشت به لیست
          </Link>
        </Button>
      </div>

      <Card className="border border-border/60 shadow-none ring-0">
        <CardHeader>
          {isLoading
            ? <Skeleton className="h-6 w-48" />
            : (
                <CardTitle>{part?.name ?? 'قطعه'}</CardTitle>
              )}
          <p className="mt-1 text-xs text-muted-foreground">
            جزئیات قطعه و زیرقطعه‌های آن
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
              <p className="text-xs text-muted-foreground">تعداد زیرقطعه</p>
              <p className="mt-1 text-xl font-bold">
                {isLoading ? '—' : (part?.itemCount ?? 0).toLocaleString('fa-IR')}
              </p>
            </div>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
              <p className="text-xs text-muted-foreground">جمع تعداد</p>
              <p className="mt-1 text-xl font-bold">
                {isLoading ? '—' : (part?.totalQuantity ?? 0).toLocaleString('fa-IR')}
              </p>
            </div>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
              <p className="text-xs text-muted-foreground">جمع خرید</p>
              <p className="mt-1 text-xl font-bold">
                {isLoading
                  ? '—'
                  : (
                      <>
                        {formatRial(part?.sumPrice ?? 0)}
                        <span className="ms-1 text-sm font-normal text-muted-foreground">تومان</span>
                      </>
                    )}
              </p>
            </div>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-center">
              <p className="text-xs text-muted-foreground">جمع فروش</p>
              <p className="mt-1 text-xl font-bold">
                {isLoading
                  ? '—'
                  : (
                      <>
                        {formatRial(part?.sumSellPrice ?? 0)}
                        <span className="ms-1 text-sm font-normal text-muted-foreground">تومان</span>
                      </>
                    )}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open)
          if (!open)
            setEditItem(null)
        }}
      >
        <Card className="border border-border/60 shadow-none ring-0">
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle className="text-base">زیرقطعه‌ها</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                سریال، هزینه و تعداد هر زیرقطعه را مدیریت کنید.
              </p>
            </div>
            {canWrite && (
              <Button
                size="sm"
                onClick={() => {
                  setEditItem(null)
                  setDialogOpen(true)
                }}
              >
                <Plus className="size-4" />
                <span className="mr-1">افزودن زیرقطعه</span>
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <DialogContent className="sm:max-w-md">
              <PartItemForm
                key={editItem?.id ?? 'new'}
                partId={partId}
                item={editItem}
                onSuccess={() => {
                  setDialogOpen(false)
                  setEditItem(null)
                  refetchItems()
                  refetchPart()
                }}
              />
            </DialogContent>

            <Input
              type="search"
              placeholder="جستجو سریال..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              className="max-w-xs text-right"
              aria-label="جستجو زیرقطعه"
            />

            <PartItemsTable
              items={(itemsData?.items ?? []) as PartItemRow[]}
              isLoading={isLoadingItems}
              pageCount={itemsData?.pagination?.totalPages ?? -1}
              rowCount={itemsData?.pagination?.total ?? 0}
              pagination={tablePagination}
              onPaginationChange={handleTablePaginationChange}
              onEditItem={(row) => {
                setEditItem(row)
                setDialogOpen(true)
              }}
              onDeleteItem={(id) => {
                deleteMutation.mutate({ id })
              }}
              deleteMutationIsPending={deleteMutation.isPending}
              canWrite={canWrite}
            />
          </CardContent>
        </Card>
      </Dialog>
    </div>
  )
}

export default PartDetailPage
