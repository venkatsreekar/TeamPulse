import { redirect } from 'next/navigation';
import ResourceTaskDetailView from '@/components/ResourceTaskDetailView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ResourceTaskDetailPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');

  const { documentId } = await params;
  return <ResourceTaskDetailView documentId={documentId} />;
}
