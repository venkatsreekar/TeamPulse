import { redirect } from 'next/navigation';
import OnboardingCheckoutView from '@/components/OnboardingCheckoutView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const user = await requireServerUser();
  if (user.membership?.membershipType !== 'PRIMARY_OWNER') {
    redirect('/company');
  }

  return <OnboardingCheckoutView user={user} />;
}
