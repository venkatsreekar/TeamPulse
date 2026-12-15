import BlockersView from '@/components/BlockersView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

interface BlockersPageProps {
  searchParams?: Promise<{
    relatedTask?: string;
    reportForTask?: string;
  }>;
}

export default async function BlockersPage({ searchParams }: BlockersPageProps) {
  const user = await requireServerUser();
  const params = searchParams ? await searchParams : undefined;

  return (
    <BlockersView
      user={user}
      initialRelatedTask={params?.relatedTask ?? ''}
      initialReportForTask={params?.reportForTask ?? ''}
    />
  );
}
