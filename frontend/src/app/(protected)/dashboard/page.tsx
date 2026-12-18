import { redirect } from 'next/navigation';
import DashboardView from '@/components/DashboardView';
import { requireServerUser } from '@/lib/auth';
import { getDefaultPostAuthRoute } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await requireServerUser();
  if (user.membership) {
    redirect(getDefaultPostAuthRoute(user));
  }

  return <DashboardView user={user} />;
}
