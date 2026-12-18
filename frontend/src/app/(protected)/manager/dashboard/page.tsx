import { redirect } from 'next/navigation';
import ManagerDashboardView from '@/components/ManagerDashboardView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerDashboardPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');
  const type = user.membership?.membershipType;
  if (type !== 'PRIMARY_OWNER' && type !== 'MANAGER') {
    redirect(type === 'RESOURCE' ? '/resource/dashboard' : '/dashboard');
  }

  return <ManagerDashboardView />;
}
