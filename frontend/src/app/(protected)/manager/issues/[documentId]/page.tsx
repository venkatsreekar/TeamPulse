import ProjectIssueDetailView from '@/components/ProjectIssueDetailView';

export default async function ManagerIssueDetailPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  return <ProjectIssueDetailView documentId={documentId} portal="manager" />;
}
