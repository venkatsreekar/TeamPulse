import { redirect } from 'next/navigation';
import LoginForm from '@/components/LoginForm';
import { getServerSessionUser } from '@/lib/auth';
import { getAvailableDemoProfiles } from '@/lib/demo-profiles';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const user = await getServerSessionUser();
  if (user) {
    redirect('/dashboard');
  }

  const quickProfiles = getAvailableDemoProfiles();

  return <LoginForm quickProfiles={quickProfiles} />;
}
