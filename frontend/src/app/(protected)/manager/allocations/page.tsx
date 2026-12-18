import { redirect } from 'next/navigation';
import ManagerAllocationsView from '@/components/ManagerAllocationsView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerAllocationsPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') {
    redirect('/onboarding');
  }
  const type = user.membership?.membershipType;
  if (type !== 'PRIMARY_OWNER' && type !== 'MANAGER') {
    redirect('/resource/my-work');
  }

  return <ManagerAllocationsView />;
}
