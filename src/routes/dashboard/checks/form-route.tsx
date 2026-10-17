import { RiArrowRightLine } from '@remixicon/react';
import { Link, useNavigate } from 'react-router';
import { ChecksForm } from '@/components/dashboard/checks/checks-form';
import { Button } from '@/components/ui/button';

export default function ChecksFormPage() {
  const navigate = useNavigate();

  return (
    <div className="space-y-3" dir="rtl">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm" className="-ms-2 h-8 px-2 text-muted-foreground">
          <Link to="/dashboard/checks" className="gap-1.5">
            <RiArrowRightLine className="size-4" />
            لیست
          </Link>
        </Button>
        <h1 className="text-lg font-semibold tracking-tight">ثبت چک</h1>
      </div>

      <ChecksForm
        onSuccess={() => {
          navigate('/dashboard/checks');
        }}
      />
    </div>
  );
}
