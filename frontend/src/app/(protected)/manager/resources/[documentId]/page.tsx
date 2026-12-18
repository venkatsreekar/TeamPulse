import { redirect } from 'next/navigation';
import ManagerResourceDetailView from '@/components/ManagerResourceDetailView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerResourceDetailPage({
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
    redirect('/resource/my-work');
  }

  const { documentId } = await params;
  return <ManagerResourceDetailView documentId={documentId} />;
}
