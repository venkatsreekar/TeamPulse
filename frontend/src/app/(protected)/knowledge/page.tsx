import KnowledgeView from '@/components/KnowledgeView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<{ article?: string; q?: string }>;
}) {
  const user = await requireServerUser();
  const resolvedParams = await searchParams;

  return (
    <KnowledgeView
      user={user}
      initialArticleDocId={resolvedParams.article}
      initialQuery={resolvedParams.q ?? ''}
    />
  );
}
