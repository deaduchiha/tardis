import { useParams } from 'react-router';
import { RepairRequestDetail } from '@/components/dashboard/repair-requests/repair-request-detail';

export default function RepairRequestDetailPage() {
  const params = useParams();
  const requestId = Number(params.requestId);

  if (!Number.isFinite(requestId) || requestId < 1) {
    return (
      <p className="text-sm text-destructive" dir="rtl">
        شناسه نامعتبر
      </p>
    );
  }

  return <RepairRequestDetail requestId={requestId} />;
}
