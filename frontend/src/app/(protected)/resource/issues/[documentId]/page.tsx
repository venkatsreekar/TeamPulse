import ProjectIssueDetailView from '@/components/ProjectIssueDetailView';

export default async function ResourceIssueDetailPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  return <ProjectIssueDetailView documentId={documentId} portal="resource" />;
}
