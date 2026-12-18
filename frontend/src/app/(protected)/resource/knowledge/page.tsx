import { redirect } from 'next/navigation';
import KnowledgeBaseView from '@/components/KnowledgeBaseView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ResourceKnowledgePage() {
  const user = await requireServerUser();
  if (user.company?.status === 'PENDING_ACTIVATION') redirect('/onboarding');
  const type = user.membership?.membershipType;
  if (type === 'PRIMARY_OWNER' || type === 'MANAGER') redirect('/manager/knowledge');

  return <KnowledgeBaseView portal="resource" />;
}
