import DailyUpdatesView from '@/components/DailyUpdatesView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function DailyUpdatesPage() {
  const user = await requireServerUser();

  return <DailyUpdatesView user={user} />;
}
