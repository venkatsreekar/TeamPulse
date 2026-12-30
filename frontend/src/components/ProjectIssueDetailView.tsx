'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { formatTimestamp } from '@/lib/format';
import type { ProjectIssueStatus, ProjectIssueSummary } from '@/types/teampulse';

const STATUS_BADGE: Record<ProjectIssueStatus, string> = {
  OPEN: 'bg-rose-50 text-rose-700 border-rose-200',
  ACKNOWLEDGED: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_PROGRESS: 'bg-sky-50 text-sky-700 border-sky-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-600 border-slate-200',
};

const ALL_STATUSES: ProjectIssueStatus[] = [
  'OPEN',
  'ACKNOWLEDGED',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
];

export default function ProjectIssueDetailView({
  documentId,
  portal,
}: {
  documentId: string;
  portal: 'manager' | 'resource';
}) {
  const [issue, setIssue] = useState<ProjectIssueSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [commentBody, setCommentBody] = useState('');
  const [nextStatus, setNextStatus] = useState<ProjectIssueStatus>('OPEN');
  const [resolutionSummary, setResolutionSummary] = useState('');
  const [saving, setSaving] = useState(false);

  const loadIssue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/project-issues/${encodeURIComponent(documentId)}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data) {
        setError(json.error?.message || json.error || 'Project issue not found');
        return;
      }
      const data = json.data as ProjectIssueSummary;
      setIssue(data);
      setNextStatus(data.status);
      setResolutionSummary(data.resolutionSummary ?? '');
    } catch {
      setError('Unable to load project issue');
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    void Promise.resolve().then(() => loadIssue());
  }, [loadIssue]);

  async function handleStatusUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (saving || portal !== 'manager') return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/project-issues/${encodeURIComponent(documentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          ...(nextStatus === 'RESOLVED' || resolutionSummary.trim()
            ? { resolutionSummary: resolutionSummary.trim() }
            : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error?.message || json.error || 'Failed to update issue status');
        return;
      }
      setIssue(json.data as ProjectIssueSummary);
      setFeedback(`Issue status updated to ${nextStatus}.`);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !commentBody.trim()) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/project-issues/${encodeURIComponent(documentId)}/comments`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: commentBody.trim() }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error?.message || json.error || 'Failed to add comment');
        return;
      }
      setCommentBody('');
      setIssue(json.data as ProjectIssueSummary);
      setFeedback('Comment posted.');
    } finally {
      setSaving(false);
    }
  }

  const backHref = portal === 'manager' ? '/manager/issues' : '/resource/issues';

  if (loading) {
    return <div className="rounded-3xl bg-white p-6 text-sm text-slate-500">Loading issue...</div>;
  }

  if (!issue) {
    return (
      <div className="space-y-4">
        <Link href={backHref} className="text-xs font-semibold text-indigo-600 hover:underline">
          ← Back to Project Issues
        </Link>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || 'Issue not found'}
        </div>
      </div>
    );
  }

  const comments = issue.comments ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={backHref} className="text-xs font-semibold text-indigo-600 hover:underline">
          ← Back to Project Issues
        </Link>
        {portal === 'manager' && issue.project?.documentId && (
          <Link
            href={`/manager/projects/${issue.project.documentId}`}
            className="text-xs font-semibold text-slate-600 hover:text-indigo-600"
          >
            Open Project: {issue.project.projectKey} — {issue.project.name} →
          </Link>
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

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
            {issue.project?.projectKey || 'PRJ'}
          </span>
          <h1 className="text-xl font-bold text-slate-900">{issue.title}</h1>
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[issue.status]}`}>
            {issue.status}
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {issue.severity}
          </span>
        </div>

        <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{issue.description}</p>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-slate-500">Category</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {issue.category.replace(/_/g, ' ')}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-slate-500">Reported By</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {issue.reportedBy?.displayName || 'Resource'}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-slate-500">Responsible Manager</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {issue.assignedTo?.displayName || 'Manager'}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-slate-500">Reported At</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {formatTimestamp(issue.createdAt)}
            </dd>
          </div>
        </dl>

        {issue.resolutionSummary && (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
            <p className="font-bold uppercase tracking-wide text-emerald-700">Resolution Summary</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{issue.resolutionSummary}</p>
            {issue.resolvedAt && (
              <p className="mt-1 text-[11px] text-emerald-700">
                Resolved by {issue.resolvedBy?.displayName || 'Manager'} on{' '}
                {formatTimestamp(issue.resolvedAt)}
              </p>
            )}
          </div>
        )}
      </section>

      {portal === 'manager' && (
        <form
          onSubmit={handleStatusUpdate}
          className="space-y-3 rounded-3xl border border-indigo-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-bold text-slate-900">Manage Issue Status</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as ProjectIssueStatus)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {ALL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              type="text"
              required={nextStatus === 'RESOLVED'}
              value={resolutionSummary}
              onChange={(e) => setResolutionSummary(e.target.value)}
              placeholder={
                nextStatus === 'RESOLVED'
                  ? 'Resolution summary (required to resolve)...'
                  : 'Optional resolution note...'
              }
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm sm:col-span-2"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? 'Updating...' : 'Update Status'}
          </button>
        </form>
      )}

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">
          Discussion &amp; Status History ({comments.length})
        </h2>

        <div className="mt-4 space-y-3">
          {comments.length === 0 ? (
            <p className="text-xs text-slate-500">No comments or status events yet.</p>
          ) : (
            comments.map((c) => (
              <div
                key={c.documentId}
                className={`rounded-2xl border p-3.5 text-xs ${
                  c.isStatusEvent
                    ? 'border-indigo-100 bg-indigo-50/50 text-indigo-900'
                    : 'border-slate-200 bg-slate-50/70 text-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {c.author?.displayName || 'Member'}
                    {c.isStatusEvent && (
                      <span className="ml-2 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                        STATUS EVENT
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {formatTimestamp(c.createdAt)}
                  </span>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-sm">{c.body}</p>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleAddComment} className="mt-5 space-y-2 border-t border-slate-100 pt-4">
          <textarea
            rows={2}
            required
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            placeholder="Write a comment or response..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={saving || !commentBody.trim()}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
          >
            Post Comment
          </button>
        </form>
      </section>
    </div>
  );
}
