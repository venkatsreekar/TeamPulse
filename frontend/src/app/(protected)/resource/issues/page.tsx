import { Suspense } from 'react';
import ProjectIssuesListView from '@/components/ProjectIssuesListView';

export default function ResourceIssuesPage() {
  return (
    <Suspense fallback={<div className="rounded-3xl bg-white p-6 text-sm text-slate-500">Loading issues...</div>}>
      <ProjectIssuesListView portal="resource" />
    </Suspense>
  );
}
