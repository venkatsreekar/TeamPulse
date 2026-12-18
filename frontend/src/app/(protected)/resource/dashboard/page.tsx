import { redirect } from 'next/navigation';
import ResourceDashboardView from '@/components/ResourceDashboardView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ResourceDashboardPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');
  const type = user.membership?.membershipType;
  if (type === 'PRIMARY_OWNER' || type === 'MANAGER') {
    redirect('/manager/dashboard');
  }
  if (type !== 'RESOURCE') {
    redirect('/dashboard');
  }

  return <ResourceDashboardView />;
}
