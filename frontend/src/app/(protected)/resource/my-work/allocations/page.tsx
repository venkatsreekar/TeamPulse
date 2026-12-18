import { redirect } from 'next/navigation';
import ResourceMyWorkView from '@/components/ResourceMyWorkView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ResourceMyWorkAllocationsPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') {
    redirect('/onboarding');
  }

  return <ResourceMyWorkView mode="allocations" />;
}
