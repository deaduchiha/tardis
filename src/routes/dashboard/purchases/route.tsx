import { useSearchParams } from 'react-router';
import DashboardTitle from '@/components/dashboard-title';
import { PurchasesList } from '@/components/dashboard/purchases/purchases-list';
import { PurchasesReport } from '@/components/dashboard/purchases/purchases-report';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function PurchasesPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'report' ? 'report' : 'list';

  return (
    <div className="space-y-4" dir="rtl">
      <DashboardTitle
        title="خریدها"
        description="خرید کالا از تأمین‌کننده‌ها؛ موجودی، قیمت تمام‌شده و قیمت فروش خودکار به‌روز می‌شوند."
      />
      <Tabs
        value={tab}
        onValueChange={(v) => {
          const next = new URLSearchParams(params);
          if (v === 'list') next.delete('tab');
          else next.set('tab', v);
          setParams(next, { replace: true });
        }}
        dir="rtl"
      >
        <TabsList>
          <TabsTrigger value="list">فهرست خریدها</TabsTrigger>
          <TabsTrigger value="report">گزارش خرید</TabsTrigger>
        </TabsList>
        <TabsContent value="list" className="mt-4">
          <PurchasesList />
        </TabsContent>
        <TabsContent value="report" className="mt-4">
          <PurchasesReport />
        </TabsContent>
      </Tabs>
    </div>
  );
}
