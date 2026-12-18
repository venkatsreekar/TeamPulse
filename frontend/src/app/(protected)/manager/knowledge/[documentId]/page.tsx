import { redirect } from 'next/navigation';
import KnowledgeArticleDetailView from '@/components/KnowledgeArticleDetailView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerKnowledgeDetailPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');
  const type = user.membership?.membershipType;
  if (type !== 'PRIMARY_OWNER' && type !== 'MANAGER') redirect('/resource/knowledge');
  const { documentId } = await params;

  return (
    <KnowledgeArticleDetailView
      documentId={documentId}
      portal="manager"
      currentMembershipDocumentId={user.membership?.documentId ?? null}
    />
  );
}
