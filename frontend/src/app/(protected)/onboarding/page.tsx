import { redirect } from 'next/navigation';
import { getServerSessionUser } from '@/lib/auth';

export default async function OnboardingPage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/manager/login');
  }
  if (user.membership?.membershipType === 'RESOURCE') {
    redirect('/resource/dashboard');
  }
  redirect('/manager/dashboard');
}
