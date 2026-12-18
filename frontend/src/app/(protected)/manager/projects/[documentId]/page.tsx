import { redirect } from 'next/navigation';
import ManagerProjectDetailView from '@/components/ManagerProjectDetailView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerProjectDetailPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') {
    redirect('/onboarding');
  }
  const type = user.membership?.membershipType;
  if (type !== 'PRIMARY_OWNER' && type !== 'MANAGER') {
    redirect('/resource/teams');
  }

  const { documentId } = await params;
  return <ManagerProjectDetailView documentId={documentId} />;
}
