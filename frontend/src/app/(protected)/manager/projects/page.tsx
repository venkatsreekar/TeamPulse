import { redirect } from 'next/navigation';
import ManagerProjectsView from '@/components/ManagerProjectsView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerProjectsPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') {
    redirect('/onboarding');
  }
  const type = user.membership?.membershipType;
  if (type !== 'PRIMARY_OWNER' && type !== 'MANAGER') {
    redirect('/resource/teams');
  }

  return <ManagerProjectsView />;
}
