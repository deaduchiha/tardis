import type { AuthUser } from '@/server/utils/session';
import { RiArrowRightLine } from '@remixicon/react';
import { Link, useNavigate, useRouteLoaderData } from 'react-router';
import { WorkshopUsageForm } from '@/components/dashboard/workshop-usages/workshop-usage-form';
import { Button } from '@/components/ui/button';
import { hasPermission, isRole } from '@/constants/permissions';

export default function WorkshopUsageFormPage() {
  const navigate = useNavigate();
  const loader = useRouteLoaderData('dashboard') as { user?: AuthUser | null } | undefined;
  const role = isRole(loader?.user?.role) ? loader.user.role : null;
  const canCreate = hasPermission(role, 'page:workshop-usages:create');

  if (!canCreate) {
    return (
      <div className="space-y-3" dir="rtl">
        <p className="text-sm text-muted-foreground">
          فقط تکنسین و مدیر می‌توانند مصرف کارگاه ثبت کنند.
        </p>
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/workshop-usages">بازگشت به لیست</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full space-y-3" dir="rtl">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm" className="-ms-2 h-8 px-2 text-muted-foreground">
          <Link to="/dashboard/workshop-usages" className="gap-1.5">
            <RiArrowRightLine className="size-4" />
            لیست
          </Link>
        </Button>
        <h1 className="text-lg font-semibold tracking-tight">ثبت مصرف قطعه</h1>
      </div>

      <WorkshopUsageForm
        onSuccess={() => {
          navigate('/dashboard/workshop-usages');
        }}
      />
    </div>
  );
}
