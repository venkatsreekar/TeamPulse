import { redirect } from 'next/navigation';
import DailyUpdateDetailView from '@/components/DailyUpdateDetailView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ResourceDailyUpdateDetailPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');
  const type = user.membership?.membershipType;
  if (type === 'PRIMARY_OWNER' || type === 'MANAGER') redirect('/manager/daily-updates');
  const { documentId } = await params;

  return <DailyUpdateDetailView documentId={documentId} portal="resource" />;
}
