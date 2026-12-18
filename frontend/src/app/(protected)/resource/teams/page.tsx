import { redirect } from 'next/navigation';
import ResourceTeamsView from '@/components/ResourceTeamsView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ResourceTeamsPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') {
    redirect('/onboarding');
  }

  return <ResourceTeamsView />;
}
