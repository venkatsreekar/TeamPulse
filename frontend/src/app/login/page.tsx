import { redirect } from 'next/navigation';
import LoginForm from '@/components/LoginForm';
import { getServerSessionUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const user = await getServerSessionUser();
  if (user) {
    redirect('/dashboard');
  }

  return <LoginForm />;
}
