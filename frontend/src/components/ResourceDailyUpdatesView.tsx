'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type {
  DailyLogSummary,
  DependencySummary,
  ProjectAllocationSummary,
  TaskAssignmentSummary,
} from '@/types/teampulse';

function getErrorMessage(json: unknown, fallback: string): string {
  const data = json as { error?: string | { message?: string } } | null;
  if (typeof data?.error === 'string' && data.error) return data.error;
  if (data?.error && typeof data.error === 'object' && typeof data.error.message === 'string' && data.error.message) {
    return data.error.message;
  }
  return fallback;
}

export default function ResourceDailyUpdatesView() {
  const [updates, setUpdates] = useState<DailyLogSummary[]>([]);
  const [allocations, setAllocations] = useState<ProjectAllocationSummary[]>([]);
  const [assignments, setAssignments] = useState<TaskAssignmentSummary[]>([]);
  const [dependencies, setDependencies] = useState<DependencySummary[]>([]);
  const [todayKolkata, setTodayKolkata] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [projectDocumentId, setProjectDocumentId] = useState('');
  const [updateDate, setUpdateDate] = useState('');
  const [completedWork, setCompletedWork] = useState('');
  const [plannedWork, setPlannedWork] = useState('');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [selectedAssignments, setSelectedAssignments] = useState<string[]>([]);
  const [selectedDependencies, setSelectedDependencies] = useState<string[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [updatesRes, allocRes, assignRes, depRes] = await Promise.all([
        fetch('/api/v2/daily-updates?pageSize=50'),
        fetch('/api/project-allocations?pageSize=100'),
        fetch('/api/task-assignments?pageSize=100'),
        fetch('/api/dependencies?pageSize=100'),
      ]);

      const updatesJson = await updatesRes.json();
      if (!updatesRes.ok) {
        throw new Error(getErrorMessage(updatesJson, 'Failed to load daily updates'));
      }
      setUpdates(Array.isArray(updatesJson.data) ? updatesJson.data : []);
      const serverToday = updatesJson?.meta?.todayKolkata;
      if (typeof serverToday === 'string' && serverToday) {
        setTodayKolkata(serverToday);
        setUpdateDate((prev) => prev || serverToday);
      }

      if (allocRes.ok) {
        const allocJson = await allocRes.json();
        setAllocations(Array.isArray(allocJson.data) ? allocJson.data : []);
      }
      if (assignRes.ok) {
        const assignJson = await assignRes.json();
        setAssignments(Array.isArray(assignJson.data) ? assignJson.data : []);
      }
      if (depRes.ok) {
        const depJson = await depRes.json();
        setDependencies(Array.isArray(depJson.data) ? depJson.data : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load daily updates');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/v2/daily-updates?pageSize=50'),
      fetch('/api/project-allocations?pageSize=100'),
      fetch('/api/task-assignments?pageSize=100'),
      fetch('/api/dependencies?pageSize=100'),
    ])
      .then(async ([updatesRes, allocRes, assignRes, depRes]) => {
        const updatesJson = await updatesRes.json();
        if (!updatesRes.ok) {
          throw new Error(getErrorMessage(updatesJson, 'Failed to load daily updates'));
        }
        if (!active) return;
        setUpdates(Array.isArray(updatesJson.data) ? updatesJson.data : []);
        const serverToday = updatesJson?.meta?.todayKolkata;
        if (typeof serverToday === 'string' && serverToday) {
          setTodayKolkata(serverToday);
          setUpdateDate((prev) => prev || serverToday);
        }
        if (allocRes.ok) {
          const allocJson = await allocRes.json();
          setAllocations(Array.isArray(allocJson.data) ? allocJson.data : []);
        }
        if (assignRes.ok) {
          const assignJson = await assignRes.json();
          setAssignments(Array.isArray(assignJson.data) ? assignJson.data : []);
        }
        if (depRes.ok) {
          const depJson = await depRes.json();
          setDependencies(Array.isArray(depJson.data) ? depJson.data : []);
        }
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load daily updates');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const allocatedProjects = Array.from(
    new Map(
      allocations
        .filter((a) => a.project && a.status !== 'CANCELLED')
        .map((a) => [a.project!.documentId, a.project!])
    ).values()
  );

  const visibleAssignments = projectDocumentId
    ? assignments.filter((a) => a.task?.project?.documentId === projectDocumentId)
    : assignments;

  const visibleDependencies = projectDocumentId
    ? dependencies.filter((d) => d.project?.documentId === projectDocumentId)
    : dependencies;

  const toggleItem = (list: string[], setList: (next: string[]) => void, id: string) => {
    if (list.includes(id)) {
      setList(list.filter((item) => item !== id));
    } else {
      setList([...list, id]);
    }
  };

  const handleCreate = async (targetStatus: 'DRAFT' | 'SUBMITTED') => {
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/v2/daily-updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectDocumentId: projectDocumentId || null,
          updateDate,
          completedWork,
          plannedWork,
          additionalNotes: additionalNotes.trim() || null,
          status: targetStatus,
          relatedAssignmentDocumentIds: selectedAssignments,
          relatedDependencyDocumentIds: selectedDependencies,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to save daily update'));
      }
      setCompletedWork('');
      setPlannedWork('');
      setAdditionalNotes('');
      setSelectedAssignments([]);
      setSelectedDependencies([]);
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save daily update');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickSubmit = async (documentId: string) => {
    setError(null);
    try {
      const res = await fetch(`/api/v2/daily-updates/${documentId}/submit`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to submit update'));
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit update');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">My Daily Updates</h1>
        <p className="text-sm text-slate-600">
          Log general or project-specific daily updates (Asia/Kolkata date{todayKolkata ? `: ${todayKolkata}` : ''}).
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Create Daily Update</h2>
        {formError && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {formError}
          </div>
        )}

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Scope</label>
            <select
              value={projectDocumentId}
              onChange={(e) => {
                setProjectDocumentId(e.target.value);
                setSelectedAssignments([]);
                setSelectedDependencies([]);
              }}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="">General / Company-wide Update</option>
              {allocatedProjects.map((p) => (
                <option key={p.documentId} value={p.documentId}>
                  {p.projectKey} — {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Update Date (Asia/Kolkata)
            </label>
            <input
              type="date"
              max={todayKolkata || undefined}
              value={updateDate}
              onChange={(e) => setUpdateDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Completed Work *</label>
            <textarea
              rows={3}
              value={completedWork}
              onChange={(e) => setCompletedWork(e.target.value)}
              placeholder="What did you complete today?"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Planned Work *</label>
            <textarea
              rows={3}
              value={plannedWork}
              onChange={(e) => setPlannedWork(e.target.value)}
              placeholder="What do you plan to work on next?"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        <div className="mt-4">
          <label className="mb-1 block text-xs font-medium text-slate-600">
            Additional Notes (optional)
          </label>
          <textarea
            rows={2}
            value={additionalNotes}
            onChange={(e) => setAdditionalNotes(e.target.value)}
            placeholder="Any context, handoff notes, or questions..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
        </div>

        {(visibleAssignments.length > 0 || visibleDependencies.length > 0) && (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {visibleAssignments.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-600">
                  Related Task Assignments
                </p>
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                  {visibleAssignments.map((a) => (
                    <label key={a.documentId} className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={selectedAssignments.includes(a.documentId)}
                        onChange={() =>
                          toggleItem(selectedAssignments, setSelectedAssignments, a.documentId)
                        }
                      />
                      <span>{a.task?.title || a.documentId}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {visibleDependencies.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-600">Related Dependencies</p>
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                  {visibleDependencies.map((d) => (
                    <label key={d.documentId} className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={selectedDependencies.includes(d.documentId)}
                        onChange={() =>
                          toggleItem(selectedDependencies, setSelectedDependencies, d.documentId)
                        }
                      />
                      <span>
                        [{d.category}] {d.externalTitle || d.dependentTask?.title || d.documentId}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleCreate('DRAFT')}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Save as Draft
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleCreate('SUBMITTED')}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Submit Update
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading update history...
        </div>
      ) : updates.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          You have not logged any daily updates yet.
        </div>
      ) : (
        <div className="space-y-3">
          {updates.map((u) => (
            <div
              key={u.documentId}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{u.updateDate}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      u.status === 'SUBMITTED'
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                        : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                    }`}
                  >
                    {u.status}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                    {u.project ? `${u.project.projectKey} — ${u.project.name}` : 'General'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {u.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => void handleQuickSubmit(u.documentId)}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      Submit
                    </button>
                  )}
                  <Link
                    href={`/resource/daily-updates/${u.documentId}`}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {u.status === 'DRAFT' ? 'Edit / View' : 'View / Edit'}
                  </Link>
                </div>
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-slate-700">{u.completedWork}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
