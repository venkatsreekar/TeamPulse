'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatTimestamp } from '@/lib/format';
import type {
  TaskIssueCategory,
  TaskIssueSeverity,
  TaskIssueStatus,
  TaskIssueSummary,
} from '@/types/teampulse';

const ISSUE_STATUS_STYLE: Record<TaskIssueStatus, string> = {
  OPEN: 'bg-rose-100 text-rose-700',
  ACKNOWLEDGED: 'bg-amber-100 text-amber-800',
  IN_PROGRESS: 'bg-indigo-100 text-indigo-700',
  RESOLVED: 'bg-emerald-100 text-emerald-700',
  CLOSED: 'bg-slate-200 text-slate-600',
};

const ISSUE_SEVERITY_STYLE: Record<TaskIssueSeverity, string> = {
  LOW: 'bg-slate-100 text-slate-700',
  MEDIUM: 'bg-blue-50 text-blue-700',
  HIGH: 'bg-amber-100 text-amber-800',
  CRITICAL: 'bg-rose-100 text-rose-700',
};

export interface ResponsibleManagerOption {
  documentId: string;
  displayName: string;
  membershipType: string;
}

interface TaskIssuesPanelProps {
  taskDocumentId: string;
  mode: 'resource' | 'manager';
  canManage?: boolean;
  managerOptions?: ResponsibleManagerOption[];
}

export default function TaskIssuesPanel({
  taskDocumentId,
  mode,
  canManage = false,
  managerOptions = [],
}: TaskIssuesPanelProps) {
  const [issues, setIssues] = useState<TaskIssueSummary[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedDetail, setExpandedDetail] = useState<TaskIssueSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Report issue form
  const [showReportForm, setShowReportForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TaskIssueCategory>('TECHNICAL');
  const [severity, setSeverity] = useState<TaskIssueSeverity>('MEDIUM');
  const [assignedToDocId, setAssignedToDocId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Comment & status update
  const [commentBody, setCommentBody] = useState('');
  const [resolutionText, setResolutionText] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/task-issues?taskDocumentId=${encodeURIComponent(taskDocumentId)}&pageSize=50`,
        { cache: 'no-store' }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load task issues');
        return;
      }
      setIssues(Array.isArray(json.data) ? json.data : []);
    } catch {
      setError('Unable to load task issues');
    } finally {
      setLoading(false);
    }
  }, [taskDocumentId]);

  useEffect(() => {
    void Promise.resolve().then(() => loadIssues());
  }, [loadIssues]);

  async function openIssueDetail(docId: string) {
    if (expandedId === docId) {
      setExpandedId(null);
      setExpandedDetail(null);
      return;
    }
    setExpandedId(docId);
    setResolutionText('');
    setCommentBody('');
    try {
      const res = await fetch(`/api/task-issues/${encodeURIComponent(docId)}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.data) {
        setExpandedDetail(json.data as TaskIssueSummary);
      }
    } catch {
      // noop
    }
  }

  async function handleReportIssue(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/task-issues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskDocumentId,
          title: title.trim(),
          description: description.trim(),
          category,
          severity,
          ...(assignedToDocId ? { assignedToDocumentId: assignedToDocId } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to report issue');
        return;
      }
      setTitle('');
      setDescription('');
      setAssignedToDocId('');
      setShowReportForm(false);
      setFeedback('Issue reported and responsible Manager notified.');
      await loadIssues();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddComment(issueDocId: string) {
    if (!commentBody.trim()) return;
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/task-issues/${encodeURIComponent(issueDocId)}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: commentBody.trim() }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to add comment');
      return;
    }
    setCommentBody('');
    setExpandedId(null);
    await openIssueDetail(issueDocId);
    await loadIssues();
  }

  async function handleStatusChange(issueDocId: string, nextStatus: TaskIssueStatus) {
    setUpdatingStatus(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/task-issues/${encodeURIComponent(issueDocId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          ...(nextStatus === 'RESOLVED' ? { resolutionSummary: resolutionText.trim() } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update issue status');
        return;
      }
      setExpandedDetail(json.data as TaskIssueSummary);
      setResolutionText('');
      setFeedback(`Issue updated to ${nextStatus}.`);
      await loadIssues();
    } finally {
      setUpdatingStatus(false);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">Task Issues ({issues.length})</h3>
          <p className="text-xs text-slate-500">
            Issue status is tracked independently of Task status.
          </p>
        </div>
        {(mode === 'resource' || canManage) && (
          <button
            type="button"
            onClick={() => setShowReportForm((v) => !v)}
            className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
          >
            {showReportForm ? 'Cancel' : 'Report Issue'}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {feedback}
        </div>
      )}

      {showReportForm && (
        <form
          onSubmit={handleReportIssue}
          className="space-y-3 rounded-2xl border border-rose-200/80 bg-rose-50/40 p-4 text-xs"
        >
          <input
            type="text"
            required
            minLength={3}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Enter issue title"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />
          <textarea
            required
            minLength={3}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the problem you are facing..."
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />
          <div className="grid gap-2 sm:grid-cols-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskIssueCategory)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="TECHNICAL">TECHNICAL</option>
              <option value="REQUIREMENT">REQUIREMENT</option>
              <option value="DEPENDENCY">DEPENDENCY</option>
              <option value="ENVIRONMENT">ENVIRONMENT</option>
              <option value="DEADLINE_RISK">DEADLINE_RISK</option>
              <option value="OTHER">OTHER</option>
            </select>
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value as TaskIssueSeverity)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
            <select
              value={assignedToDocId}
              onChange={(e) => setAssignedToDocId(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">
                {managerOptions.length > 0
                  ? 'Default Responsible Manager'
                  : 'Primary Owner (default)'}
              </option>
              {managerOptions.map((m) => (
                <option key={m.documentId} value={m.documentId}>
                  {m.displayName} ({m.membershipType})
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
          >
            {submitting ? 'Submitting...' : 'Submit Issue'}
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-xs text-slate-500">Loading issues...</p>
      ) : issues.length === 0 ? (
        <p className="text-xs text-slate-500">No issues reported on this task.</p>
      ) : (
        <div className="space-y-2.5 text-xs">
          {issues.map((iss) => {
            const isOpen = expandedId === iss.documentId;
            return (
              <div
                key={iss.documentId}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <button
                  type="button"
                  onClick={() => void openIssueDetail(iss.documentId)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 text-left"
                >
                  <div>
                    <span className="font-bold text-slate-900">{iss.title}</span>
                    <p className="text-[11px] text-slate-500">
                      Reported by {iss.reportedBy?.displayName ?? 'Member'} • Assigned to{' '}
                      {iss.assignedTo?.displayName ?? 'Primary Owner'} • {iss.commentsCount} comment(s)
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        ISSUE_SEVERITY_STYLE[iss.severity] ?? ISSUE_SEVERITY_STYLE.MEDIUM
                      }`}
                    >
                      {iss.severity}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        ISSUE_STATUS_STYLE[iss.status] ?? ISSUE_STATUS_STYLE.OPEN
                      }`}
                    >
                      {iss.status}
                    </span>
                  </div>
                </button>

                {isOpen && expandedDetail?.documentId === iss.documentId && (
                  <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
                    <p className="text-slate-700">{expandedDetail.description}</p>
                    {expandedDetail.resolutionSummary && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-900">
                        <strong>Resolution:</strong> {expandedDetail.resolutionSummary}
                      </div>
                    )}

                    {mode === 'manager' && canManage && (
                      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                        <div className="flex flex-wrap gap-1.5">
                          {expandedDetail.status === 'OPEN' && (
                            <button
                              type="button"
                              disabled={updatingStatus}
                              onClick={() => void handleStatusChange(iss.documentId, 'ACKNOWLEDGED')}
                              className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                            >
                              Acknowledge
                            </button>
                          )}
                          {(expandedDetail.status === 'OPEN' ||
                            expandedDetail.status === 'ACKNOWLEDGED') && (
                            <button
                              type="button"
                              disabled={updatingStatus}
                              onClick={() => void handleStatusChange(iss.documentId, 'IN_PROGRESS')}
                              className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                            >
                              Mark In Progress
                            </button>
                          )}
                          {expandedDetail.status === 'RESOLVED' && (
                            <button
                              type="button"
                              disabled={updatingStatus}
                              onClick={() => void handleStatusChange(iss.documentId, 'CLOSED')}
                              className="rounded-lg bg-slate-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                            >
                              Close Issue
                            </button>
                          )}
                        </div>
                        {expandedDetail.status !== 'RESOLVED' &&
                          expandedDetail.status !== 'CLOSED' && (
                            <div className="flex flex-wrap gap-2">
                              <input
                                type="text"
                                value={resolutionText}
                                onChange={(e) => setResolutionText(e.target.value)}
                                placeholder="Enter resolution summary to resolve..."
                                className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                              />
                              <button
                                type="button"
                                disabled={updatingStatus || !resolutionText.trim()}
                                onClick={() => void handleStatusChange(iss.documentId, 'RESOLVED')}
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                Resolve
                              </button>
                            </div>
                          )}
                      </div>
                    )}

                    {/* Immutable Comment & Status History */}
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-500">History &amp; Comments</p>
                      {(expandedDetail.comments ?? []).map((c) => (
                        <div
                          key={c.documentId}
                          className={`rounded-lg px-2.5 py-1.5 ${
                            c.isStatusEvent
                              ? 'border border-slate-200 bg-white italic text-slate-600'
                              : 'bg-white text-slate-800'
                          }`}
                        >
                          <div className="flex justify-between gap-2 text-[10px] text-slate-400">
                            <span className="font-semibold text-slate-600">
                              {c.author?.displayName ?? 'Member'}
                            </span>
                            <span>{formatTimestamp(c.createdAt)}</span>
                          </div>
                          <p className="mt-0.5">{c.body}</p>
                        </div>
                      ))}
                    </div>

                    {(mode === 'resource' || canManage) && (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={commentBody}
                          onChange={(e) => setCommentBody(e.target.value)}
                          placeholder="Write a comment or response..."
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddComment(iss.documentId)}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                        >
                          Reply
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
