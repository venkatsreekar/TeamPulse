import TeamView from '@/components/TeamView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function TeamPage() {
  const user = await requireServerUser();

  return <TeamView user={user} />;
}
