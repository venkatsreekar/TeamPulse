'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { formatTimestamp } from '@/lib/format';
import type {
  ProjectAllocationSummary,
  ProjectIssueCategory,
  ProjectIssueSeverity,
  ProjectIssueStatus,
  ProjectIssueSummary,
  ProjectSummary,
} from '@/types/teampulse';

const STATUS_BADGE: Record<ProjectIssueStatus, string> = {
  OPEN: 'bg-rose-50 text-rose-700 border-rose-200',
  ACKNOWLEDGED: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_PROGRESS: 'bg-sky-50 text-sky-700 border-sky-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-600 border-slate-200',
};

const SEVERITY_BADGE: Record<ProjectIssueSeverity, string> = {
  LOW: 'bg-slate-100 text-slate-700',
  MEDIUM: 'bg-blue-50 text-blue-700',
  HIGH: 'bg-amber-100 text-amber-800',
  CRITICAL: 'bg-rose-100 text-rose-700',
};

const CATEGORIES: Array<{ value: ProjectIssueCategory; label: string }> = [
  { value: 'TECHNICAL', label: 'Technical Problem' },
  { value: 'MISSING_INFO', label: 'Missing Information' },
  { value: 'ACCESS', label: 'Access Issue' },
  { value: 'EXTERNAL_DEPENDENCY', label: 'External Dependency' },
  { value: 'REQUIREMENT_CLARIFICATION', label: 'Requirement Clarification' },
  { value: 'OTHER', label: 'Other' },
];

const SEVERITIES: ProjectIssueSeverity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const STATUSES: ProjectIssueStatus[] = ['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

export default function ProjectIssuesListView({ portal }: { portal: 'manager' | 'resource' }) {
  const searchParams = useSearchParams();
  const initialProject = searchParams.get('project') || '';

  const [issues, setIssues] = useState<ProjectIssueSummary[]>([]);
  const [projects, setProjects] = useState<Array<{ documentId: string; name: string; projectKey: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState(initialProject);

  // Resource report form
  const [showForm, setShowForm] = useState(portal === 'resource' && Boolean(initialProject));
  const [reportProjectId, setReportProjectId] = useState(initialProject);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ProjectIssueCategory>('TECHNICAL');
  const [severity, setSeverity] = useState<ProjectIssueSeverity>('MEDIUM');
  const [submitting, setSubmitting] = useState(false);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ pageSize: '100' });
      if (statusFilter) params.set('status', statusFilter);
      if (severityFilter) params.set('severity', severityFilter);
      if (projectFilter) params.set('projectDocumentId', projectFilter);

      const res = await fetch(`/api/project-issues?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error?.message || json.error || 'Failed to load project issues');
        return;
      }
      setIssues(Array.isArray(json.data) ? json.data : []);
    } catch {
      setError('Failed to load project issues');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, severityFilter, projectFilter]);

  useEffect(() => {
    void Promise.resolve().then(() => loadIssues());
  }, [loadIssues]);

  useEffect(() => {
    let active = true;
    if (portal === 'manager') {
      fetch('/api/projects?pageSize=100', { cache: 'no-store' })
        .then((r) => r.json())
        .then((json) => {
          if (!active) return;
          const items = Array.isArray(json.data) ? (json.data as ProjectSummary[]) : [];
          setProjects(items.map((p) => ({ documentId: p.documentId, name: p.name, projectKey: p.projectKey })));
        })
        .catch(() => {});
    } else {
      fetch('/api/project-allocations?pageSize=100', { cache: 'no-store' })
        .then((r) => r.json())
        .then((json) => {
          if (!active) return;
          const allocs = Array.isArray(json.data) ? (json.data as ProjectAllocationSummary[]) : [];
          const activeProjects = Array.from(
            new Map(
              allocs
                .filter((a) => a.status === 'ACTIVE' && a.project)
                .map((a) => [
                  a.project!.documentId,
                  {
                    documentId: a.project!.documentId,
                    name: a.project!.name,
                    projectKey: a.project!.projectKey,
                  },
                ])
            ).values()
          );
          setProjects(activeProjects);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [portal]);

  async function handleReportIssue(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/project-issues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectDocumentId: reportProjectId,
          title: title.trim(),
          description: description.trim(),
          category,
          severity,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error?.message || json.error || 'Failed to report issue');
        return;
      }
      setTitle('');
      setDescription('');
      setCategory('TECHNICAL');
      setSeverity('MEDIUM');
      setShowForm(false);
      setFeedback('Issue reported and routed to your Manager.');
      await loadIssues();
    } finally {
      setSubmitting(false);
    }
  }

  const basePath = portal === 'manager' ? '/manager/issues' : '/resource/issues';
  const openCount = issues.filter(
    (i) => i.status === 'OPEN' || i.status === 'ACKNOWLEDGED' || i.status === 'IN_PROGRESS'
  ).length;
  const resolvedCount = issues.filter((i) => i.status === 'RESOLVED' || i.status === 'CLOSED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            {portal === 'manager' ? 'Project Issues' : 'Report an Issue'}
          </h1>
          <p className="text-sm text-slate-600">
            {portal === 'manager'
              ? 'Review, respond to, resolve, and close Resource-reported project issues.'
              : 'Report technical problems, missing info, access issues, or external blockers on your assigned projects.'}
          </p>
        </div>
        {portal === 'resource' && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            {showForm ? 'Close Form' : '+ Report Project Issue'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      {portal === 'resource' && showForm && (
        <form
          onSubmit={handleReportIssue}
          className="space-y-4 rounded-3xl border border-indigo-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-bold text-slate-900">Report a New Project Issue</h2>
          <p className="text-xs text-slate-500">
            Your report is automatically routed to your company&apos;s Manager.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="issue-report-project" className="mb-1 block text-xs font-medium text-slate-600">
                Project *
              </label>
              <select
                id="issue-report-project"
                name="projectDocumentId"
                required
                value={reportProjectId}
                onChange={(e) => setReportProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select Active Project...</option>
                {projects.map((p) => (
                  <option key={p.documentId} value={p.documentId}>
                    {p.projectKey} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="issue-report-category" className="mb-1 block text-xs font-medium text-slate-600">
                Category
              </label>
              <select
                id="issue-report-category"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ProjectIssueCategory)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="issue-report-severity" className="mb-1 block text-xs font-medium text-slate-600">
                Severity
              </label>
              <select
                id="issue-report-severity"
                name="severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as ProjectIssueSeverity)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="issue-report-title" className="mb-1 block text-xs font-medium text-slate-600">
              Issue Title *
            </label>
            <input
              id="issue-report-title"
              name="title"
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Issue title (e.g. Missing staging API credentials)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="issue-report-description" className="mb-1 block text-xs font-medium text-slate-600">
              Description *
            </label>
            <textarea
              id="issue-report-description"
              name="description"
              required
              minLength={5}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the problem, impact, and what assistance you need..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || projects.length === 0}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {submitting ? 'Submitting...' : 'Submit Issue Report'}
          </button>
          {projects.length === 0 && (
            <p className="text-xs text-amber-700">
              You need an active project allocation before you can report a project issue.
            </p>
          )}
        </form>
      )}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Total Issues</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{issues.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Open / Active</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{openCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Resolved / Closed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{resolvedCount}</p>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <div>
          <label htmlFor="issue-filter-project" className="mb-1 block text-xs font-medium text-slate-600">
            Project
          </label>
          <select
            id="issue-filter-project"
            name="projectFilter"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Projects</option>
            {projects.map((p) => (
              <option key={p.documentId} value={p.documentId}>
                {p.projectKey} — {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="issue-filter-status" className="mb-1 block text-xs font-medium text-slate-600">
            Status
          </label>
          <select
            id="issue-filter-status"
            name="statusFilter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="issue-filter-severity" className="mb-1 block text-xs font-medium text-slate-600">
            Severity
          </label>
          <select
            id="issue-filter-severity"
            name="severityFilter"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Severities</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading issues...
        </div>
      ) : issues.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No project issues found.
        </div>
      ) : (
        <div className="space-y-3">
          {issues.map((iss) => (
            <Link
              key={iss.documentId}
              href={`${basePath}/${iss.documentId}`}
              className="block rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-300"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                      {iss.project?.projectKey || 'PRJ'}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900">{iss.title}</h3>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600">{iss.description}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${SEVERITY_BADGE[iss.severity]}`}>
                    {iss.severity}
                  </span>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[iss.status]}`}>
                    {iss.status}
                  </span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                <span>Project: {iss.project?.name || '—'}</span>
                <span>Category: {iss.category.replace(/_/g, ' ')}</span>
                <span>Reporter: {iss.reportedBy?.displayName || 'Resource'}</span>
                <span>Manager: {iss.assignedTo?.displayName || 'Manager'}</span>
                <span>Comments: {iss.commentsCount}</span>
                <span>Reported: {formatTimestamp(iss.createdAt)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
