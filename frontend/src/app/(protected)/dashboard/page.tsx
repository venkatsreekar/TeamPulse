import DashboardView from '@/components/DashboardView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await requireServerUser();

  return <DashboardView user={user} />;
}
