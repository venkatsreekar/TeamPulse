import { redirect } from 'next/navigation';
import ManagerDailyWorkDetailView from '@/components/ManagerDailyWorkDetailView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerDailyWorkDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ membershipDocumentId: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');
  const type = user.membership?.membershipType;
  if (type !== 'PRIMARY_OWNER' && type !== 'MANAGER') redirect('/resource/daily-updates');

  const { membershipDocumentId } = await params;
  const query = await searchParams;

  return (
    <ManagerDailyWorkDetailView
      membershipDocumentId={membershipDocumentId}
      initialDate={query.date ?? ''}
    />
  );
}
