import { redirect } from 'next/navigation';
import CompanyHubView from '@/components/CompanyHubView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function CompanyPage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') {
    redirect('/onboarding');
  }

  return <CompanyHubView user={user} />;
}
