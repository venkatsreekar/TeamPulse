'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatTimestamp } from '@/lib/format';
import type { ResourceDashboardData } from '@/types/teampulse';
import { RoleIconBadge } from './Badges';
import { TaskScheduleBadge } from './TaskScheduleBadge';

function getErrorMessage(json: unknown, fallback: string): string {
  const data = json as { error?: string | { message?: string } } | null;
  if (typeof data?.error === 'string' && data.error) return data.error;
  if (data?.error && typeof data.error === 'object' && typeof data.error.message === 'string' && data.error.message) {
    return data.error.message;
  }
  return fallback;
}

function ResourceDashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading Resource dashboard">
      <div className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />
    </div>
  );
}

export default function ResourceDashboardView() {
  const [data, setData] = useState<ResourceDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [taskTab, setTaskTab] = useState<
    'ALL' | 'IN_PROGRESS' | 'IN_REVIEW' | 'OVERDUE' | 'UPCOMING' | 'COMPLETED'
  >('ALL');

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/dashboard/resource', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Unable to load Resource dashboard'));
      }
      setData(json.data as ResourceDashboardData);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Unable to load Resource dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/dashboard/resource', { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(getErrorMessage(json, 'Unable to load Resource dashboard'));
        }
        return json.data as ResourceDashboardData;
      })
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setData(null);
        setError(err instanceof Error ? err.message : 'Unable to load Resource dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <ResourceDashboardSkeleton />;
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
        <h2 className="text-base font-semibold">Dashboard Data Unavailable</h2>
        <p className="mt-1 text-sm">{error || 'No data available.'}</p>
        <button
          type="button"
          onClick={() => void fetchDashboard()}
          className="mt-4 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const {
    asOfDate,
    company,
    membership,
    personalOverview,
    myCurrentWork,
    myTasks,
    myAllocations,
    myDailyUpdates,
    dependenciesAffectingWork,
  } = data;

  const displayedTasks =
    taskTab === 'IN_PROGRESS'
      ? myTasks.inProgressTasks
      : taskTab === 'IN_REVIEW'
        ? myTasks.inReviewTasks
        : taskTab === 'OVERDUE'
          ? myTasks.overdueTasks
          : taskTab === 'UPCOMING'
            ? myTasks.upcomingDueTasks
            : taskTab === 'COMPLETED'
              ? myTasks.completedTasks
              : myTasks.assignedTasks;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-emerald-100 bg-gradient-to-r from-white via-emerald-50/40 to-sky-50/40 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <RoleIconBadge membershipType="RESOURCE" size="sm" />
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Hi, {membership?.displayName || 'Resource'}
              </h1>
              <span className="rounded-full bg-emerald-100/80 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                My Workspace
              </span>
            </div>
            <p className="text-xs font-medium text-slate-500">
              {company?.name} • {asOfDate} (IST) • {personalOverview.activeProjectsCount} Active Project{personalOverview.activeProjectsCount === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/resource/my-work/tasks"
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              My Tasks
            </Link>
            <Link
              href="/resource/daily-updates"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50/40"
            >
              Daily Update
            </Link>
            <button
              type="button"
              onClick={() => void fetchDashboard()}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Personal Overview Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Link
          href="/resource/my-work/allocations"
          className="group flex items-start justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              My Projects
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              {personalOverview.activeAllocationCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {personalOverview.activeProjectsCount} active assignment{personalOverview.activeProjectsCount === 1 ? '' : 's'}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
          </span>
        </Link>

        <Link
          href="/resource/my-work/tasks"
          className="group flex items-start justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Open Tasks
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              {personalOverview.activeAssignedTaskCount}
            </p>
            <p className="mt-1 text-xs font-medium text-sky-700">
              {personalOverview.inProgressTaskCount} in progress • {personalOverview.blockedTaskCount ?? 0} blocked
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 transition group-hover:bg-sky-600 group-hover:text-white">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          </span>
        </Link>

        <div className="flex items-start justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Completed
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-emerald-700">
              {personalOverview.completedTaskCount}
              {personalOverview.overdueTaskCount > 0 && (
                <span className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                  {personalOverview.overdueTaskCount} overdue
                </span>
              )}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {personalOverview.completedOnTimeCount ?? 0} on time •{' '}
              {personalOverview.completedLateCount ?? 0} late •{' '}
              {personalOverview.completedDateUnavailableCount ?? 0} date unavailable
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
          </span>
        </div>

        <Link
          href="/resource/daily-updates"
          className="group flex items-start justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Today&apos;s Log
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              {(myDailyUpdates.todayGeneralUpdate ? 1 : 0) +
                myDailyUpdates.todayProjectUpdates.length}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              General: {myDailyUpdates.todayGeneralUpdate?.status || 'Not logged'}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 transition group-hover:bg-amber-500 group-hover:text-white">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
          </span>
        </Link>
      </div>

      {/* My Current Work (per allocated project) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              My Current Work by Project
            </h2>
            <p className="text-xs text-slate-500">
              Your selected Current Focus task for each allocated project.
            </p>
          </div>
          <Link
            href="/resource/my-work/tasks"
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Change Focus / Update Status &rarr;
          </Link>
        </div>

        {myCurrentWork.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            You do not have any active project allocations right now.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {myCurrentWork.map((item) => (
              <div
                key={item.allocationDocumentId}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {item.project ? `${item.project.projectKey} — ${item.project.name}` : 'Project'}
                    </p>
                    <p className="text-xs text-slate-600">
                      {item.responsibility} ({item.allocationStatus})
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                    {item.project?.status || item.allocationStatus}
                  </span>
                </div>

                <div className="mt-3 rounded-md border border-slate-200 bg-white p-3">
                  {item.currentFocusTask ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/resource/my-work/tasks/${item.currentFocusTask.taskDocumentId}`}
                          className="text-xs font-semibold text-indigo-700 hover:underline"
                        >
                          {item.currentFocusTask.title}
                        </Link>
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                          {item.currentFocusTask.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Due: {item.currentFocusTask.plannedDueDate || '—'} • Last updated:{' '}
                        {formatTimestamp(item.currentFocusTask.updatedAt)}
                      </p>
                    </>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">
                        No current task selected
                      </span>
                      {item.assignedTasksCount > 0 && (
                        <Link
                          href="/resource/my-work/tasks"
                          className="text-xs font-medium text-indigo-600 hover:underline"
                        >
                          Select Focus
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* My Tasks & My Allocations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">My Tasks</h2>
            <Link
              href="/resource/my-work/tasks"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              All Tasks &rarr;
            </Link>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                ['ALL', `Active (${myTasks.assignedTasks.length})`],
                ['IN_PROGRESS', `In Progress (${myTasks.inProgressTasks.length})`],
                ['IN_REVIEW', `In Review (${myTasks.inReviewTasks.length})`],
                ['OVERDUE', `Overdue (${myTasks.overdueTasks.length})`],
                ['UPCOMING', `Upcoming (${myTasks.upcomingDueTasks.length})`],
                ['COMPLETED', `Completed (${myTasks.completedTasks.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTaskTab(key)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                  taskTab === key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {displayedTasks.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No tasks in this category.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {displayedTasks.slice(0, 8).map((t) => (
                <Link
                  key={t.documentId}
                  href={`/resource/my-work/tasks/${t.documentId}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 transition hover:border-indigo-300"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{t.title}</p>
                    <p className="text-slate-600">
                      {t.project?.projectKey} • Due: {t.plannedDueDate || '—'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <TaskScheduleBadge
                      state={t.scheduleState}
                      label={t.scheduleStateLabel}
                    />
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {t.status}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">My Allocations</h2>
              <p className="text-xs text-slate-500">
                {myAllocations.summary.activeProjectsCount} active project
                {myAllocations.summary.activeProjectsCount === 1 ? '' : 's'} assigned
              </p>
            </div>
            <Link
              href="/resource/my-work/allocations"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Allocation History &rarr;
            </Link>
          </div>

          <div className="mt-3 space-y-3 text-xs">
            <div>
              <p className="font-semibold uppercase tracking-wide text-slate-500">Current</p>
              {myAllocations.currentAllocations.length === 0 ? (
                <p className="mt-1 text-slate-500">No current allocations.</p>
              ) : (
                <div className="mt-1.5 space-y-1.5">
                  {myAllocations.currentAllocations.map((a) => (
                    <div
                      key={a.documentId}
                      className="flex items-center justify-between rounded-lg border border-slate-200 p-2.5"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {a.project?.projectKey} — {a.project?.name}
                        </p>
                        <p className="text-slate-600">
                          {a.responsibility} • {a.plannedStartDate} &rarr; {a.plannedEndDate}
                        </p>
                      </div>
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700">
                        {a.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {myAllocations.upcomingAllocations.length > 0 && (
              <div>
                <p className="font-semibold uppercase tracking-wide text-slate-500">Upcoming</p>
                <p className="mt-1 text-slate-700">
                  {myAllocations.upcomingAllocations
                    .map(
                      (a) =>
                        `${a.project?.projectKey} (starts ${a.plannedStartDate})`
                    )
                    .join(' • ')}
                </p>
              </div>
            )}

            {myAllocations.historicalAllocations.length > 0 && (
              <p className="text-slate-500">
                Historical allocations recorded: {myAllocations.historicalAllocations.length}
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Dependencies Affecting Work & Daily Updates */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Dependencies Affecting My Work
          </h2>
          {dependenciesAffectingWork.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No unresolved dependencies blocking your active tasks or projects.
            </p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {dependenciesAffectingWork.map((d) => (
                <div key={d.documentId} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {d.dependentTask?.title || d.externalTitle || 'Dependency'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        d.status === 'CRITICAL'
                          ? 'bg-rose-100 text-rose-700'
                          : d.status === 'DELAYED'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">
                    {d.category}
                    {d.relationshipType ? ` • ${d.relationshipType}` : ''}
                    {d.predecessorTask ? ` • Waiting on: ${d.predecessorTask.title}` : ''}
                  </p>
                  {d.expectedDate && (
                    <p className="text-slate-500">Expected: {d.expectedDate}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">My Daily Updates</h2>
            <Link
              href="/resource/daily-updates"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Log / Edit &rarr;
            </Link>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="font-semibold text-slate-800">Today ({asOfDate})</p>
              <p className="mt-1 text-slate-600">
                General update:{' '}
                <strong>{myDailyUpdates.todayGeneralUpdate?.status || 'Not logged'}</strong>
              </p>
              <p className="text-slate-600">
                Project updates today: {myDailyUpdates.todayProjectUpdates.length}
              </p>
            </div>
            {myDailyUpdates.recentUpdates.slice(0, 4).map((u) => (
              <Link
                key={u.documentId}
                href={`/resource/daily-updates/${u.documentId}`}
                className="block rounded-lg border border-slate-200 p-2.5 hover:border-indigo-300"
              >
                <div className="flex justify-between font-medium text-slate-800">
                  <span>{u.project ? u.project.projectKey : 'General'}</span>
                  <span>
                    {u.updateDate} ({u.status})
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-1 text-slate-600">{u.completedWork}</p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
