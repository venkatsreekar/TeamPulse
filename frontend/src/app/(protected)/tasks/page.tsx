import TasksView from '@/components/TasksView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function TasksPage() {
  const user = await requireServerUser();

  return <TasksView user={user} />;
}
