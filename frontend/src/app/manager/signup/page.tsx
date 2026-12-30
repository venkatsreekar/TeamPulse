import { redirect } from 'next/navigation';
import { getServerSessionUser } from '@/lib/auth';
import { getDefaultPostAuthRoute } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function ManagerSignupPage() {
  const user = await getServerSessionUser();
  if (user) {
    redirect(getDefaultPostAuthRoute(user));
  }
  redirect('/manager/login');
}
