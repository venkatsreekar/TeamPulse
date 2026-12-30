import { redirect } from 'next/navigation';
import ManagerDailyUpdatesView from '@/components/ManagerDailyUpdatesView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerDailyUpdatesPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');
  const type = user.membership?.membershipType;
  if (type !== 'PRIMARY_OWNER' && type !== 'MANAGER') redirect('/resource/daily-updates');

  const query = await searchParams;
  return <ManagerDailyUpdatesView initialProjectFilter={query.project ?? ''} />;
}
