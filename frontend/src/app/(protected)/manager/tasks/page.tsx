import { redirect } from 'next/navigation';
import ManagerTasksView from '@/components/ManagerTasksView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerTasksPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');
  const type = user.membership?.membershipType;
  if (type !== 'PRIMARY_OWNER' && type !== 'MANAGER') redirect('/resource/my-work/tasks');

  return <ManagerTasksView />;
}
