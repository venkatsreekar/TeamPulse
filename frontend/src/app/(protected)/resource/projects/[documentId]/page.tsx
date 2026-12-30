import ResourceProjectDetailView from '@/components/ResourceProjectDetailView';

export default async function ResourceProjectDetailPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  return <ResourceProjectDetailView documentId={documentId} />;
}
