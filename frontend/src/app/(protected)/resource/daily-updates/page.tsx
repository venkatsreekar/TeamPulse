import { redirect } from 'next/navigation';
import ResourceDailyUpdatesView from '@/components/ResourceDailyUpdatesView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ResourceDailyUpdatesPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');
  const type = user.membership?.membershipType;
  if (type === 'PRIMARY_OWNER' || type === 'MANAGER') redirect('/manager/daily-updates');

  return <ResourceDailyUpdatesView />;
}
