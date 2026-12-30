'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  DailyPlanSummary,
  DailyReminderSummary,
  PlanItemOutcome,
} from '@/types/teampulse';

interface CompanyNowMeta {
  todayDate: string;
  hhmm: string;
  timeZone: string;
  morningDeadline: string;
  eodDeadline: string;
}

interface AssignedProjectOption {
  documentId: string;
  name: string;
  projectKey: string;
  status: string;
  responsibility?: string | null;
}

interface MorningDraftItem {
  projectDocumentId: string;
  plannedWork: string;
  expectedOutcome: string;
  notes: string;
}

interface EodDraftItem {
  itemDocumentId: string;
  projectLabel: string;
  plannedWork: string;
  outcome: PlanItemOutcome;
  actualCompletedWork: string;
  remainingWork: string;
  blockerDetails: string;
  nextSteps: string;
}

interface HistoryEntry {
  recordType: 'DAILY_PLAN' | 'LEGACY_DAILY_LOG';
  documentId: string;
  workingDate: string;
  morningStatus?: string | null;
  eodStatus?: string | null;
  items?: Array<{
    documentId: string;
    plannedWork: string;
    outcome: PlanItemOutcome;
    project?: { documentId: string; name: string; projectKey: string } | null;
  }>;
  project?: { documentId: string; name: string; projectKey: string } | null;
  completedWork?: string | null;
  plannedWork?: string | null;
  status?: string | null;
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

export default function ResourceDailyUpdatesView() {
  const [activeTab, setActiveTab] = useState<'morning' | 'eod' | 'history'>('morning');
  const [workingDate, setWorkingDate] = useState('');
  const [companyNow, setCompanyNow] = useState<CompanyNowMeta | null>(null);
  const [plan, setPlan] = useState<DailyPlanSummary | null>(null);
  const [assignedProjects, setAssignedProjects] = useState<AssignedProjectOption[]>([]);
  const [reminders, setReminders] = useState<DailyReminderSummary[]>([]);
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Morning Plan state
  const [morningItems, setMorningItems] = useState<MorningDraftItem[]>([
    { projectDocumentId: '', plannedWork: '', expectedOutcome: '', notes: '' },
  ]);
  const [isRevising, setIsRevising] = useState(false);
  const [revisionReason, setRevisionReason] = useState('');

  // EOD state
  const [eodItems, setEodItems] = useState<EodDraftItem[]>([]);
  const [amendmentReason, setAmendmentReason] = useState('');

  const syncFormsFromPlan = useCallback(
    (loadedPlan: DailyPlanSummary | null, projectsList: AssignedProjectOption[]) => {
      if (loadedPlan && loadedPlan.items.length > 0) {
        setMorningItems(
          loadedPlan.items.map((it) => ({
            projectDocumentId: it.project?.documentId || projectsList[0]?.documentId || '',
            plannedWork: it.plannedWork || '',
            expectedOutcome: it.expectedOutcome || '',
            notes: it.notes || '',
          }))
        );
        setEodItems(
          loadedPlan.items.map((it) => ({
            itemDocumentId: it.documentId,
            projectLabel: it.project ? `${it.project.projectKey} — ${it.project.name}` : 'Project',
            plannedWork: it.plannedWork,
            outcome: it.outcome || 'NOT_STARTED',
            actualCompletedWork: it.actualCompletedWork || '',
            remainingWork: it.remainingWork || '',
            blockerDetails: it.blockerDetails || '',
            nextSteps: it.nextSteps || '',
          }))
        );
      } else {
        setMorningItems([
          {
            projectDocumentId: projectsList[0]?.documentId || '',
            plannedWork: '',
            expectedOutcome: '',
            notes: '',
          },
        ]);
        setEodItems([]);
      }
    },
    []
  );

  const loadMyDay = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = workingDate ? `?date=${encodeURIComponent(workingDate)}` : '';
      const res = await fetch(`/api/v2/daily-plans/my-day${qs}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load your Daily Plan');
        return;
      }
      const data = json.data;
      setCompanyNow(data.companyNow ?? null);
      if (!workingDate && data.workingDate) setWorkingDate(data.workingDate);
      const loadedPlan: DailyPlanSummary | null = data.plan ?? null;
      const projectsList: AssignedProjectOption[] = Array.isArray(data.assignedProjects)
        ? data.assignedProjects
        : [];
      setPlan(loadedPlan);
      setAssignedProjects(projectsList);
      setReminders(Array.isArray(data.reminders) ? data.reminders : []);
      setIsRevising(false);
      setRevisionReason('');
      setAmendmentReason('');
      syncFormsFromPlan(loadedPlan, projectsList);
    } catch {
      setError('Failed to load your Daily Plan');
    } finally {
      setLoading(false);
    }
  }, [workingDate, syncFormsFromPlan]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadMyDay();
    });
    return () => {
      cancelled = true;
    };
  }, [loadMyDay]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/v2/daily-plans/history', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(json.data)) {
        setHistoryEntries(json.data);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'history') return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadHistory();
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, loadHistory]);

  async function handleDismissReminder(documentId: string) {
    const res = await fetch(
      `/api/v2/daily-plans/reminders/${encodeURIComponent(documentId)}/dismiss`,
      { method: 'POST' }
    );
    if (res.ok) {
      setReminders((prev) => prev.filter((r) => r.documentId !== documentId));
    }
  }

  function addMorningItem() {
    setMorningItems((prev) => [
      ...prev,
      {
        projectDocumentId: assignedProjects[0]?.documentId || '',
        plannedWork: '',
        expectedOutcome: '',
        notes: '',
      },
    ]);
  }

  function removeMorningItem(index: number) {
    setMorningItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  }

  async function handleSubmitMorning(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const payloadItems = morningItems.map((it) => ({
        projectDocumentId: it.projectDocumentId,
        plannedWork: it.plannedWork.trim(),
        expectedOutcome: it.expectedOutcome.trim(),
        notes: it.notes.trim(),
      }));

      const url = plan
        ? `/api/v2/daily-plans/${encodeURIComponent(plan.documentId)}/revise`
        : '/api/v2/daily-plans/morning';
      const method = plan ? 'PATCH' : 'POST';
      const body = plan
        ? { items: payloadItems, reason: revisionReason.trim() || undefined }
        : { workingDate, items: payloadItems };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to save Work Plan');
        return;
      }
      setFeedback(plan ? 'Work Plan revised and recorded.' : 'Work Plan submitted.');
      await loadMyDay();
    } catch {
      setError('Failed to save Work Plan');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitEod(e: React.FormEvent) {
    e.preventDefault();
    if (!plan || saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/v2/daily-plans/${encodeURIComponent(plan.documentId)}/eod`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amendmentReason: amendmentReason.trim() || undefined,
            items: eodItems.map((it) => ({
              itemDocumentId: it.itemDocumentId,
              outcome: it.outcome,
              actualCompletedWork: it.actualCompletedWork.trim(),
              remainingWork: it.remainingWork.trim(),
              blockerDetails: it.blockerDetails.trim(),
              nextSteps: it.nextSteps.trim(),
            })),
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to submit End-of-Day Report');
        return;
      }
      setFeedback('End-of-Day Report submitted.');
      await loadMyDay();
    } catch {
      setError('Failed to submit End-of-Day Report');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">My Daily Updates</h1>
          <p className="text-sm text-slate-600">
            Submit your Work Plan at the start of the day and update your End-of-Day Report
            {companyNow
              ? ` · Deadlines: ${companyNow.morningDeadline} / ${companyNow.eodDeadline} (${companyNow.timeZone})`
              : ''}
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="my-working-date" className="text-xs font-semibold text-slate-600">
              Date
            </label>
            <input
              id="my-working-date"
              type="date"
              value={workingDate}
              onChange={(e) => setWorkingDate(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
            />
          </div>

          <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
            {(
              [
                { id: 'morning', label: "Today's Plan" },
                { id: 'eod', label: 'End-of-Day Report' },
                { id: 'history', label: 'My Submission History' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Automatic Reminders Banner */}
      {reminders.length > 0 && (
        <div className="space-y-2">
          {reminders.map((rem) => (
            <div
              key={rem.documentId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900"
            >
              <div>
                <span className="font-bold">
                  {rem.reminderType === 'MORNING_PLAN'
                    ? 'Work Plan Reminder: '
                    : 'End-of-Day Report Reminder: '}
                </span>
                <span>{rem.message}</span>
              </div>
              <button
                type="button"
                onClick={() => handleDismissReminder(rem.documentId)}
                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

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

      {/* TAB 1: MORNING PLAN */}
      {activeTab === 'morning' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          {loading ? (
            <p className="py-6 text-center text-sm text-slate-500">Loading your plan...</p>
          ) : assignedProjects.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              You do not have an active or planned Project assignment yet. Ask your Manager to
              assign you to a Project.
            </p>
          ) : plan && !isRevising ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Work Plan Submitted ({plan.workingDate})
                  </h2>
                  <p className="text-xs text-slate-500">
                    {plan.items.length} planned work item{plan.items.length === 1 ? '' : 's'} ·{' '}
                    {plan.revisionCount} revision{plan.revisionCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsRevising(true)}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Revise Plan
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('eod')}
                    className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Go to End-of-Day Report →
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {plan.items.map((it, idx) => (
                  <div
                    key={it.documentId || idx}
                    className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                        {it.project ? `${it.project.projectKey} — ${it.project.name}` : 'Project'}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${outcomeBadgeClass(
                          it.outcome
                        )}`}
                      >
                        {it.outcome.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="mt-2 font-medium text-slate-900">{it.plannedWork}</p>
                    {it.expectedOutcome && (
                      <p className="mt-1 text-slate-600">
                        <span className="font-semibold">Expected outcome:</span>{' '}
                        {it.expectedOutcome}
                      </p>
                    )}
                    {it.notes && (
                      <p className="mt-1 text-slate-500">
                        <span className="font-semibold">Notes:</span> {it.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitMorning} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {plan ? 'Revise Work Plan' : 'Submit Work Plan'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Add one or more planned work items across your assigned Projects.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addMorningItem}
                  className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  + Add Work Item
                </button>
              </div>

              <div className="space-y-4">
                {morningItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">Item #{idx + 1}</span>
                      {morningItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeMorningItem(idx)}
                          className="text-xs font-semibold text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`morning-project-${idx}`}
                          className="mb-1 block text-xs font-semibold text-slate-600"
                        >
                          Project *
                        </label>
                        <select
                          id={`morning-project-${idx}`}
                          required
                          value={item.projectDocumentId}
                          onChange={(e) =>
                            setMorningItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, projectDocumentId: e.target.value } : row
                              )
                            )
                          }
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                        >
                          <option value="">Select assigned project...</option>
                          {assignedProjects.map((p) => (
                            <option key={p.documentId} value={p.documentId}>
                              {p.projectKey} — {p.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor={`morning-expected-${idx}`}
                          className="mb-1 block text-xs font-semibold text-slate-600"
                        >
                          Expected Outcome (optional)
                        </label>
                        <input
                          id={`morning-expected-${idx}`}
                          type="text"
                          value={item.expectedOutcome}
                          onChange={(e) =>
                            setMorningItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, expectedOutcome: e.target.value } : row
                              )
                            )
                          }
                          placeholder="e.g., Ready for QA review"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor={`morning-work-${idx}`}
                        className="mb-1 block text-xs font-semibold text-slate-600"
                      >
                        Planned Work Description *
                      </label>
                      <textarea
                        id={`morning-work-${idx}`}
                        rows={2}
                        required
                        value={item.plannedWork}
                        onChange={(e) =>
                          setMorningItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, plannedWork: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Describe what you plan to work on today..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`morning-notes-${idx}`}
                        className="mb-1 block text-xs font-semibold text-slate-600"
                      >
                        Notes (optional)
                      </label>
                      <input
                        id={`morning-notes-${idx}`}
                        type="text"
                        value={item.notes}
                        onChange={(e) =>
                          setMorningItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, notes: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Any context for your Manager..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {plan && (
                <div>
                  <label
                    htmlFor="morning-revision-reason"
                    className="mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Reason for Plan Revision (optional)
                  </label>
                  <input
                    id="morning-revision-reason"
                    type="text"
                    value={revisionReason}
                    onChange={(e) => setRevisionReason(e.target.value)}
                    placeholder="e.g., Added urgent client bugfix"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              )}

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {saving
                    ? 'Saving...'
                    : plan
                      ? 'Save Plan Revision'
                      : 'Submit Work Plan'}
                </button>
                {plan && (
                  <button
                    type="button"
                    onClick={() => setIsRevising(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}
        </section>
      )}

      {/* TAB 2: END-OF-DAY REPORT */}
      {activeTab === 'eod' && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          {!plan ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-600">
                Submit your Work Plan for {workingDate} first so your End-of-Day Report connects
                directly to your planned items.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('morning')}
                className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Go to Work Plan
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitEod} className="space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  End-of-Day Report ({plan.workingDate})
                </h2>
                <p className="text-xs text-slate-500">
                  Update the outcome, actual work completed, blockers, and next steps for each
                  planned item.
                </p>
              </div>

              <div className="space-y-4">
                {eodItems.map((item, idx) => (
                  <div
                    key={item.itemDocumentId}
                    className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                          {item.projectLabel}
                        </span>
                        <p className="mt-1.5 text-xs font-semibold text-slate-900">
                          Planned: {item.plannedWork}
                        </p>
                      </div>

                      <div>
                        <label
                          htmlFor={`eod-outcome-${idx}`}
                          className="mb-1 block text-[11px] font-semibold text-slate-600"
                        >
                          Outcome *
                        </label>
                        <select
                          id={`eod-outcome-${idx}`}
                          value={item.outcome}
                          onChange={(e) =>
                            setEodItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, outcome: e.target.value as PlanItemOutcome }
                                  : row
                              )
                            )
                          }
                          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900"
                        >
                          <option value="COMPLETED">COMPLETED</option>
                          <option value="IN_PROGRESS">IN_PROGRESS</option>
                          <option value="BLOCKED">BLOCKED</option>
                          <option value="NOT_STARTED">NOT_STARTED</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`eod-completed-${idx}`}
                          className="mb-1 block text-xs font-semibold text-slate-600"
                        >
                          Actual Work Completed
                        </label>
                        <textarea
                          id={`eod-completed-${idx}`}
                          rows={2}
                          value={item.actualCompletedWork}
                          onChange={(e) =>
                            setEodItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, actualCompletedWork: e.target.value } : row
                              )
                            )
                          }
                          placeholder="What did you actually complete today?"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`eod-remaining-${idx}`}
                          className="mb-1 block text-xs font-semibold text-slate-600"
                        >
                          Remaining Work
                        </label>
                        <textarea
                          id={`eod-remaining-${idx}`}
                          rows={2}
                          value={item.remainingWork}
                          onChange={(e) =>
                            setEodItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, remainingWork: e.target.value } : row
                              )
                            )
                          }
                          placeholder="What work remains (if any)?"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`eod-blocker-${idx}`}
                          className="mb-1 block text-xs font-semibold text-slate-600"
                        >
                          Blockers / Assistance Needed
                        </label>
                        <input
                          id={`eod-blocker-${idx}`}
                          type="text"
                          value={item.blockerDetails}
                          onChange={(e) =>
                            setEodItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, blockerDetails: e.target.value } : row
                              )
                            )
                          }
                          placeholder="Describe any blocker or help needed..."
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`eod-next-${idx}`}
                          className="mb-1 block text-xs font-semibold text-slate-600"
                        >
                          Next Steps
                        </label>
                        <input
                          id={`eod-next-${idx}`}
                          type="text"
                          value={item.nextSteps}
                          onChange={(e) =>
                            setEodItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, nextSteps: e.target.value } : row
                              )
                            )
                          }
                          placeholder="Next step for tomorrow..."
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {plan.eodSubmittedAt && (
                <div>
                  <label
                    htmlFor="eod-amendment-reason"
                    className="mb-1 block text-xs font-semibold text-slate-600"
                  >
                    Reason for EOD Update (optional)
                  </label>
                  <input
                    id="eod-amendment-reason"
                    type="text"
                    value={amendmentReason}
                    onChange={(e) => setAmendmentReason(e.target.value)}
                    placeholder="e.g., Updated blocker status"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving
                  ? 'Submitting...'
                  : plan.eodSubmittedAt
                    ? 'Update End-of-Day Report'
                    : 'Submit End-of-Day Report'}
              </button>
            </form>
          )}
        </section>
      )}

      {/* TAB 3: MY SUBMISSION HISTORY */}
      {activeTab === 'history' && (
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-sm font-bold text-slate-900">My Submission History</h2>
            <p className="text-xs text-slate-500">
              Your past Daily Plans and historical Daily Updates.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Summary</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyEntries.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      No submission history found.
                    </td>
                  </tr>
                ) : (
                  historyEntries.map((entry) => (
                    <tr key={`${entry.recordType}-${entry.documentId}`}>
                      <td className="px-4 py-3 font-mono font-medium text-slate-900">
                        {entry.workingDate}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            entry.recordType === 'DAILY_PLAN'
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {entry.recordType === 'DAILY_PLAN' ? 'Two-Stage Plan' : 'Legacy Update'}
                        </span>
                      </td>
                      <td className="max-w-lg px-4 py-3 text-slate-700">
                        {entry.recordType === 'DAILY_PLAN'
                          ? (entry.items || []).map((it) => it.plannedWork).join(' • ') || '—'
                          : entry.completedWork || entry.plannedWork || '—'}
                      </td>
                      <td className="px-4 py-3">
                        {entry.recordType === 'DAILY_PLAN'
                          ? `Plan: ${entry.morningStatus} · EOD: ${entry.eodStatus}`
                          : entry.status || 'SUBMITTED'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
