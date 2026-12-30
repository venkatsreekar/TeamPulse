'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type {
  DailyPlanSummary,
  ManagerFollowUpSummary,
  PlanItemOutcome,
  ProjectIssueSummary,
} from '@/types/teampulse';

interface CompanyNowMeta {
  todayDate: string;
  hhmm: string;
  timeZone: string;
  morningDeadline: string;
  eodDeadline: string;
}

interface DetailAllocation {
  documentId: string;
  responsibility?: string | null;
  status: string;
  plannedStartDate?: string | null;
  plannedEndDate?: string | null;
  project?: {
    documentId: string;
    name: string;
    projectKey: string;
    status: string;
  } | null;
}

interface LegacyLogItem {
  documentId: string;
  updateDate: string;
  completedWork?: string | null;
  plannedWork?: string | null;
  additionalNotes?: string | null;
  status: string;
  submittedAt?: string | null;
  project?: { documentId: string; name: string; projectKey: string } | null;
}

interface ResourceDetailPayload {
  workingDate: string;
  companyNow: CompanyNowMeta;
  resource: {
    documentId: string;
    displayName: string;
    membershipType: string;
    status: string;
    user?: { email?: string | null } | null;
  };
  allocations: DetailAllocation[];
  projectIssues: Pick<
    ProjectIssueSummary,
    'documentId' | 'title' | 'severity' | 'status' | 'createdAt' | 'project'
  >[];
  dailyPlan: DailyPlanSummary | null;
  previousDailyPlan: DailyPlanSummary | null;
  legacyLogs: LegacyLogItem[];
}

function outcomeBadgeClass(outcome: PlanItemOutcome) {
  switch (outcome) {
    case 'COMPLETED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'IN_PROGRESS':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'BLOCKED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'NOT_STARTED':
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function formatOutcome(outcome: PlanItemOutcome) {
  switch (outcome) {
    case 'COMPLETED':
      return 'Completed';
    case 'IN_PROGRESS':
      return 'In Progress';
    case 'BLOCKED':
      return 'Blocked';
    case 'NOT_STARTED':
    default:
      return 'Not Started';
  }
}

export default function ManagerDailyWorkDetailView({
  membershipDocumentId,
  initialDate,
}: {
  membershipDocumentId: string;
  initialDate?: string;
}) {
  const [workingDate, setWorkingDate] = useState(initialDate || '');
  const [detail, setDetail] = useState<ResourceDetailPayload | null>(null);
  const [followUps, setFollowUps] = useState<ManagerFollowUpSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newNote, setNewNote] = useState('');
  const [newItemDocId, setNewItemDocId] = useState('');
  const [newStatus, setNewStatus] = useState<'OPEN' | 'IN_PROGRESS' | 'RESOLVED'>('OPEN');
  const [savingNote, setSavingNote] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const dateQs = workingDate ? `?date=${encodeURIComponent(workingDate)}` : '';
      const fuQs = new URLSearchParams({
        resource: membershipDocumentId,
      });
      const [detailRes, fuRes] = await Promise.all([
        fetch(`/api/v2/daily-plans/resource/${encodeURIComponent(membershipDocumentId)}${dateQs}`, {
          cache: 'no-store',
        }),
        fetch(`/api/v2/manager-follow-ups?${fuQs.toString()}`, { cache: 'no-store' }),
      ]);

      const detailJson = await detailRes.json().catch(() => ({}));
      if (!detailRes.ok) {
        setError(detailJson.error || 'Failed to load resource daily work detail');
        return;
      }
      const data = detailJson.data as ResourceDetailPayload;
      setDetail(data);
      if (!workingDate && data?.workingDate) {
        setWorkingDate(data.workingDate);
      }

      if (fuRes.ok) {
        const fuJson = await fuRes.json().catch(() => ({}));
        setFollowUps(Array.isArray(fuJson.data) ? fuJson.data : []);
      }
    } catch {
      setError('Failed to load resource daily work detail');
    } finally {
      setLoading(false);
    }
  }, [membershipDocumentId, workingDate]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadData();
    });
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  async function handleCreateFollowUp(e: React.FormEvent) {
    e.preventDefault();
    if (!detail?.dailyPlan?.documentId || !newTitle.trim() || !newNote.trim() || savingNote) return;
    setSavingNote(true);
    setError(null);
    try {
      const res = await fetch('/api/v2/manager-follow-ups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dailyPlanDocumentId: detail.dailyPlan.documentId,
          ...(newItemDocId ? { dailyPlanItemDocumentId: newItemDocId } : {}),
          title: newTitle.trim(),
          internalNote: newNote.trim(),
          status: newStatus,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to save private follow-up note');
        return;
      }
      setNewTitle('');
      setNewNote('');
      setNewItemDocId('');
      setNewStatus('OPEN');
      await loadData();
    } catch {
      setError('Failed to save private follow-up note');
    } finally {
      setSavingNote(false);
    }
  }

  async function handleUpdateFollowUpStatus(
    documentId: string,
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'
  ) {
    setUpdatingId(documentId);
    try {
      const res = await fetch(`/api/v2/manager-follow-ups/${encodeURIComponent(documentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await loadData();
      }
    } finally {
      setUpdatingId(null);
    }
  }

  if (loading && !detail) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading Resource daily work profile...
      </div>
    );
  }

  const plan = detail?.dailyPlan ?? null;
  const prevPlan = detail?.previousDailyPlan ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/manager/daily-updates"
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
          >
            ← Back to Daily Updates Roster
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">
            {detail?.resource?.displayName || 'Resource'} — Daily Work Profile
          </h1>
          <p className="text-xs text-slate-500">
            {detail?.resource?.user?.email || '—'} · {detail?.resource?.membershipType || 'RESOURCE'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="detail-working-date" className="text-xs font-semibold text-slate-600">
            Working Date
          </label>
          <input
            id="detail-working-date"
            type="date"
            value={workingDate}
            onChange={(e) => setWorkingDate(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Active Allocations & Reported Issues */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Assigned Projects</h2>
          {detail?.allocations?.length ? (
            <ul className="mt-3 space-y-2">
              {detail.allocations.map((alloc) => (
                <li
                  key={alloc.documentId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    {alloc.project ? (
                      <Link
                        href={`/manager/projects/${alloc.project.documentId}`}
                        className="font-semibold text-indigo-700 hover:underline"
                      >
                        {alloc.project.projectKey} — {alloc.project.name}
                      </Link>
                    ) : (
                      <span className="font-semibold text-slate-700">Unlinked Project</span>
                    )}
                    <p className="mt-0.5 text-slate-500">
                      {alloc.responsibility || 'No responsibility specified'}
                    </p>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    {alloc.status}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-slate-500">No active or planned project assignments.</p>
          )}
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Recent Reported Project Issues</h2>
          {detail?.projectIssues?.length ? (
            <ul className="mt-3 space-y-2">
              {detail.projectIssues.map((iss) => (
                <li
                  key={iss.documentId}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/manager/issues/${iss.documentId}`}
                      className="block truncate font-semibold text-slate-900 hover:text-indigo-700 hover:underline"
                    >
                      {iss.title}
                    </Link>
                    <p className="mt-0.5 text-slate-500">
                      {iss.project ? `${iss.project.projectKey} — ${iss.project.name}` : 'Project'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                      {iss.severity}
                    </span>
                    <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                      {iss.status}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-slate-500">No Project Issues reported by this Resource.</p>
          )}
        </section>
      </div>

      {/* Morning Plan + EOD Outcomes */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Daily Plan &amp; End-of-Day Report ({detail?.workingDate})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Work Plan: {plan?.morningStatus || 'PENDING'}
              {plan?.morningSubmittedAt
                ? ` (${new Date(plan.morningSubmittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
                : ''}
              {' · '}
              EOD: {plan?.eodStatus || 'NOT_DUE'}
              {plan?.eodSubmittedAt
                ? ` (${new Date(plan.eodSubmittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
                : ''}
            </p>
          </div>
          {plan && (
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              {plan.revisionCount} Revision{plan.revisionCount === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {!plan ? (
          <p className="py-6 text-center text-sm text-slate-500">
            No Work Plan submitted for {detail?.workingDate}.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {plan.items.map((item, idx) => (
              <div
                key={item.documentId || idx}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                      {item.project ? `${item.project.projectKey} — ${item.project.name}` : 'Project'}
                    </span>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${outcomeBadgeClass(
                      item.outcome
                    )}`}
                  >
                    {formatOutcome(item.outcome)}
                  </span>
                </div>

                <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-slate-600">Planned Work</p>
                    <p className="mt-1 whitespace-pre-wrap text-slate-900">{item.plannedWork}</p>
                    {item.expectedOutcome && (
                      <p className="mt-1.5 text-slate-500">
                        <span className="font-medium text-slate-600">Expected outcome:</span>{' '}
                        {item.expectedOutcome}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div>
                      <p className="font-semibold text-slate-600">Actual Work Completed</p>
                      <p className="mt-0.5 whitespace-pre-wrap text-slate-900">
                        {item.actualCompletedWork || '—'}
                      </p>
                    </div>
                    {item.remainingWork && (
                      <p className="text-slate-700">
                        <span className="font-semibold text-slate-600">Remaining:</span>{' '}
                        {item.remainingWork}
                      </p>
                    )}
                    {item.blockerDetails && (
                      <p className="rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-rose-800">
                        <span className="font-semibold">Blocker:</span> {item.blockerDetails}
                      </p>
                    )}
                    {item.nextSteps && (
                      <p className="text-slate-700">
                        <span className="font-semibold text-slate-600">Next steps:</span>{' '}
                        {item.nextSteps}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {detail?.legacyLogs && detail.legacyLogs.length > 0 && (
          <div className="mt-6 border-t border-slate-100 pt-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Legacy Daily Updates ({detail.legacyLogs.length})
            </h3>
            <div className="mt-2 space-y-2">
              {detail.legacyLogs.map((log) => (
                <div
                  key={log.documentId}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <p className="font-semibold text-slate-800">
                    {log.project ? `${log.project.projectKey} — ${log.project.name}` : 'General'}
                  </p>
                  <p className="mt-1 text-slate-700">
                    <span className="font-medium">Completed:</span> {log.completedWork || '—'}
                  </p>
                  <p className="mt-0.5 text-slate-700">
                    <span className="font-medium">Planned:</span> {log.plannedWork || '—'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Previous Day Comparison & Revision History */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Plan Revision History</h2>
          {plan?.revisions?.length ? (
            <ul className="mt-3 space-y-2">
              {plan.revisions.map((rev, idx) => (
                <li
                  key={rev.documentId || idx}
                  className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-indigo-700">
                      Rev #{idx + 1} · {rev.revisionType}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {rev.changedAt ? new Date(rev.changedAt).toLocaleString() : '—'}
                    </span>
                  </div>
                  {(rev.newPlannedWork || rev.previousPlannedWork) && (
                    <p className="mt-1 text-slate-700">
                      {rev.newPlannedWork || rev.previousPlannedWork}
                    </p>
                  )}
                  {rev.reason && (
                    <p className="mt-0.5 text-slate-500">Reason: {rev.reason}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-slate-500">No revisions recorded for this date.</p>
          )}
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">
            Previous Working Day Comparison
            {prevPlan ? ` (${prevPlan.workingDate})` : ''}
          </h2>
          {prevPlan ? (
            <ul className="mt-3 space-y-2">
              {prevPlan.items.map((item, idx) => (
                <li
                  key={item.documentId || idx}
                  className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {item.project ? `${item.project.projectKey} — ${item.project.name}` : 'Project'}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${outcomeBadgeClass(
                        item.outcome
                      )}`}
                    >
                      {formatOutcome(item.outcome)}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700">{item.plannedWork}</p>
                  {item.remainingWork && (
                    <p className="mt-1 text-amber-800">Remaining: {item.remainingWork}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-slate-500">No previous Daily Plan found.</p>
          )}
        </section>
      </div>

      {/* Private Internal Manager Follow-Up Notes */}
      <section className="rounded-3xl border border-indigo-200/80 bg-indigo-50/30 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Private Manager Follow-Up Notes
            </h2>
            <p className="text-xs text-slate-600">
              Strictly private to the Manager. Never visible to Resources.
            </p>
          </div>
          <span className="rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
            Internal Only
          </span>
        </div>

        {plan ? (
          <form onSubmit={handleCreateFollowUp} className="mt-4 space-y-3 rounded-2xl bg-white p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="followup-title"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  Title *
                </label>
                <input
                  id="followup-title"
                  type="text"
                  required
                  minLength={2}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Short follow-up topic..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="followup-item"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  Related Work Item (optional)
                </label>
                <select
                  id="followup-item"
                  value={newItemDocId}
                  onChange={(e) => setNewItemDocId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                >
                  <option value="">Entire Daily Plan</option>
                  {plan.items.map((it) => (
                    <option key={it.documentId} value={it.documentId}>
                      {it.project ? `${it.project.projectKey}: ` : ''}
                      {it.plannedWork.slice(0, 48)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="followup-status"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  Initial Status
                </label>
                <select
                  id="followup-status"
                  value={newStatus}
                  onChange={(e) =>
                    setNewStatus(e.target.value as 'OPEN' | 'IN_PROGRESS' | 'RESOLVED')
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="RESOLVED">RESOLVED</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="followup-note"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Internal Note *
              </label>
              <textarea
                id="followup-note"
                rows={3}
                required
                minLength={2}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Record coaching notes, blocker follow-up actions, or check-in reminders..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={savingNote || !newTitle.trim() || !newNote.trim()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {savingNote ? 'Saving Note...' : 'Add Private Follow-Up'}
            </button>
          </form>
        ) : (
          <p className="mt-3 rounded-2xl bg-white/80 p-3 text-xs text-slate-600">
            Follow-up notes can be attached once the Resource submits a Daily Plan for this date.
          </p>
        )}

        <div className="mt-4 space-y-2.5">
          {followUps.length === 0 ? (
            <p className="text-xs text-slate-500">No private follow-up notes for this Resource.</p>
          ) : (
            followUps.map((fu) => (
              <div
                key={fu.documentId}
                className="rounded-2xl border border-slate-200 bg-white p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{fu.title}</span>
                    {fu.dailyPlanWorkingDate && (
                      <span className="font-mono text-[11px] text-slate-500">
                        {fu.dailyPlanWorkingDate}
                      </span>
                    )}
                    {fu.dailyPlanItem?.projectName && (
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {fu.dailyPlanItem.projectName}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={updatingId === fu.documentId || fu.status === st}
                        onClick={() => handleUpdateFollowUpStatus(fu.documentId, st)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                          fu.status === st
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-slate-800">{fu.internalNote}</p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
