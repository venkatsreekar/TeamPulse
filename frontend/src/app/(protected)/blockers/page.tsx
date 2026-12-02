import BlockersView from '@/components/BlockersView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function BlockersPage() {
  const user = await requireServerUser();

  return <BlockersView user={user} />;
}
