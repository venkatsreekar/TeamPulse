import { redirect } from 'next/navigation';
import ResourceTasksView from '@/components/ResourceTasksView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ResourceTasksPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');

  return <ResourceTasksView />;
}
