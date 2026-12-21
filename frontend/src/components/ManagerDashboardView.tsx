'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { formatTimestamp } from '@/lib/format';
import type { ManagerDashboardData, V2TaskStatus } from '@/types/teampulse';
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

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading dashboard">
      <div className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />
        <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    </div>
  );
}

export default function ManagerDashboardView() {
  const [data, setData] = useState<ManagerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cwProjectFilter, setCwProjectFilter] = useState('');
  const [cwResourceFilter, setCwResourceFilter] = useState('');
  const [cwStatusFilter, setCwStatusFilter] = useState<'' | V2TaskStatus>('');
  const [cwFocusFilter, setCwFocusFilter] = useState<'ALL' | 'SELECTED' | 'NONE'>('ALL');

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/dashboard/manager', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Unable to load Manager dashboard'));
      }
      setData(json.data as ManagerDashboardData);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Unable to load Manager dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/dashboard/manager', { cache: 'no-store' })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(getErrorMessage(json, 'Unable to load Manager dashboard'));
        }
        return json.data as ManagerDashboardData;
      })
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setData(null);
        setError(err instanceof Error ? err.message : 'Unable to load Manager dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <DashboardSkeleton />;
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
    role,
    asOfDate,
    companyOverview,
    ownerSection,
    projectOverview,
    resourceOverview,
    taskDependencyOverview,
    currentWork,
    dailyUpdatesOverview,
  } = data;

  const isPrimaryOwner = role === 'PRIMARY_OWNER' && ownerSection !== null;

  const totalAllTasks =
    taskDependencyOverview.tasksByStatus.TODO +
    taskDependencyOverview.tasksByStatus.IN_PROGRESS +
    (taskDependencyOverview.tasksByStatus.BLOCKED ?? 0) +
    taskDependencyOverview.tasksByStatus.IN_REVIEW +
    taskDependencyOverview.tasksByStatus.COMPLETED +
    taskDependencyOverview.tasksByStatus.CANCELLED;

  const filteredCurrentWork = currentWork.filter((cw) => {
    if (cwProjectFilter && cw.project?.documentId !== cwProjectFilter) return false;
    if (cwResourceFilter && cw.resource?.documentId !== cwResourceFilter) return false;
    if (cwFocusFilter === 'SELECTED' && !cw.currentFocusTask) return false;
    if (cwFocusFilter === 'NONE' && cw.currentFocusTask) return false;
    if (cwStatusFilter) {
      const hasFocusWithStatus = cw.currentFocusTask?.status === cwStatusFilter;
      const hasOtherWithStatus = cw.otherAssignedTasks.some((t) => t.status === cwStatusFilter);
      if (!hasFocusWithStatus && !hasOtherWithStatus) return false;
    }
    return true;
  });

  const cwProjects = Array.from(
    new Map(
      currentWork
        .filter((cw) => cw.project)
        .map((cw) => [cw.project!.documentId, cw.project!])
    ).values()
  );

  const cwResources = Array.from(
    new Map(
      currentWork
        .filter((cw) => cw.resource?.documentId)
        .map((cw) => [cw.resource!.documentId, cw.resource!])
    ).values()
  );

  return (
    <div className="space-y-6">
      {/* Header / Company Overview */}
      <div className="rounded-2xl border border-indigo-100 bg-gradient-to-r from-white via-indigo-50/40 to-sky-50/40 p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {companyOverview.company?.name || 'Company Workspace'}
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {companyOverview.company?.status || 'ACTIVE'}
              </span>
              <span className="rounded-full bg-indigo-100/80 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                {isPrimaryOwner ? 'Primary Owner' : 'Manager'}
              </span>
            </div>
            <p className="text-xs font-medium text-slate-500">
              {asOfDate} (IST) • {companyOverview.activeTeamCount} Teams •{' '}
              {companyOverview.activeManagerCount} Managers • {companyOverview.activeProjectCount} Active Projects
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/manager/projects"
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              Projects
            </Link>
            <Link
              href="/manager/tasks"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/40"
            >
              Tasks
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

      {/* Primary Owner Only: Subscription & Ownership */}
      {isPrimaryOwner && ownerSection && (
        <section
          aria-label="Owner Governance & Subscription"
          className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Primary Owner: Subscription, Billing &amp; Ownership
              </h2>
              <p className="text-xs text-slate-600">
                Restricted to Primary Owner accounts. Managers cannot view billing or ownership controls.
              </p>
            </div>
            <Link
              href="/company"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Manage Plan &amp; Ownership
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Subscription Plan
              </p>
              {ownerSection.subscription ? (
                <>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {ownerSection.subscription.planName}
                  </p>
                  <p className="text-xs text-slate-600">
                    {ownerSection.subscription.planCode} • {ownerSection.subscription.billingCycle} •{' '}
                    <span className="font-semibold text-emerald-700">
                      {ownerSection.subscription.status}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {ownerSection.subscription.expiryDate
                      ? `Expires: ${ownerSection.subscription.expiryDate.slice(0, 10)}`
                      : 'No expiry set'}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-xs text-slate-500">No active subscription record</p>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Demo Billing History
              </p>
              {ownerSection.recentTransactions.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No payment transactions recorded.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {ownerSection.recentTransactions.slice(0, 3).map((txn) => (
                    <li key={txn.documentId} className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-slate-700">{txn.transactionRef}</span>
                      <span className="shrink-0 font-semibold text-slate-900">
                        {txn.currency} {txn.amount} ({txn.status})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Ownership Transfer Status
              </p>
              {ownerSection.pendingOwnershipTransfers.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">No pending ownership transfer requests.</p>
              ) : (
                <ul className="mt-2 space-y-1.5 text-xs">
                  {ownerSection.pendingOwnershipTransfers.map((tr) => (
                    <li key={tr.documentId} className="rounded bg-amber-50 p-2 text-amber-900">
                      Pending transfer to{' '}
                      <strong>{tr.toMembership?.displayName || 'Manager'}</strong>
                      {tr.expiresAt ? ` (expires ${tr.expiresAt.slice(0, 10)})` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Key Overview Statistics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Link
          href="/manager/projects"
          className="group flex items-start justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Projects
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              {companyOverview.activeProjectCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {companyOverview.activeProjectCount} active of {projectOverview.totalProjects}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
          </span>
        </Link>

        <Link
          href="/manager/resources"
          className="group flex items-start justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Resources
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              {resourceOverview.totalActiveResources}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {resourceOverview.resourcesWithActiveAllocations} on active projects
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 transition group-hover:bg-sky-600 group-hover:text-white">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
          </span>
        </Link>

        <Link
          href="/manager/tasks"
          className="group flex items-start justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Tasks Done
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-emerald-700">
              {taskDependencyOverview.completedTasks}
              <span className="ml-1 text-base font-medium text-slate-400">
                / {taskDependencyOverview.totalActiveTasks + taskDependencyOverview.completedTasks}
              </span>
            </p>
            <p className="mt-1 text-xs font-medium text-rose-600">
              {taskDependencyOverview.overdueTasksCount} overdue right now
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition group-hover:bg-emerald-600 group-hover:text-white">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></svg>
          </span>
        </Link>

        <Link
          href="/manager/tasks"
          className="group flex items-start justify-between rounded-2xl border border-rose-200/70 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-rose-300 hover:shadow-md"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-rose-600">
              Needs Attention
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-rose-700">
              {taskDependencyOverview.criticalDependenciesCount +
                taskDependencyOverview.delayedDependenciesCount +
                (taskDependencyOverview.tasksByStatus.BLOCKED ?? 0)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {taskDependencyOverview.tasksByStatus.BLOCKED ?? 0} blocked •{' '}
              {taskDependencyOverview.criticalDependenciesCount} critical •{' '}
              {taskDependencyOverview.delayedDependenciesCount} delayed
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 transition group-hover:bg-rose-600 group-hover:text-white">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
          </span>
        </Link>
      </div>

      {/* Task & Project Distribution Visual Bars */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">Project Portfolio Status</h2>
          <div className="mt-3 space-y-2.5 text-xs">
            {(
              [
                ['ACTIVE', 'bg-emerald-500'],
                ['PLANNING', 'bg-sky-500'],
                ['ON_HOLD', 'bg-amber-500'],
                ['COMPLETED', 'bg-indigo-500'],
                ['ARCHIVED', 'bg-slate-400'],
              ] as const
            ).map(([status, color]) => {
              const count = projectOverview.countsByStatus[status] ?? 0;
              const pct =
                projectOverview.totalProjects > 0
                  ? Math.round((count / projectOverview.totalProjects) * 100)
                  : 0;
              return (
                <div key={status} className="space-y-1">
                  <div className="flex justify-between text-slate-700">
                    <span>{status}</span>
                    <span className="font-medium">{count}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900">Task Status Breakdown</h2>
          <div className="mt-3 space-y-2.5 text-xs">
            {(
              [
                ['IN_PROGRESS', 'bg-indigo-500'],
                ['BLOCKED', 'bg-rose-500'],
                ['TODO', 'bg-slate-500'],
                ['IN_REVIEW', 'bg-amber-500'],
                ['COMPLETED', 'bg-emerald-500'],
                ['CANCELLED', 'bg-slate-300'],
              ] as const
            ).map(([status, color]) => {
              const count = taskDependencyOverview.tasksByStatus[status] ?? 0;
              const pct = totalAllTasks > 0 ? Math.round((count / totalAllTasks) * 100) : 0;
              return (
                <div key={status} className="space-y-1">
                  <div className="flex justify-between text-slate-700">
                    <span>{status}</span>
                    <span className="font-medium">{count}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Current Work — Essential Requirement */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Current Work Across Projects
            </h2>
            <p className="text-xs text-slate-600">
              Shows each Resource&apos;s active Current Focus task per project allocation (derived from validated TaskAssignment focus state).
            </p>
          </div>
          <Link
            href="/manager/tasks"
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Open Task Board &rarr;
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            aria-label="Filter Current Work by Project"
            value={cwProjectFilter}
            onChange={(e) => setCwProjectFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
          >
            <option value="">All Projects</option>
            {cwProjects.map((p) => (
              <option key={p.documentId} value={p.documentId}>
                {p.projectKey} — {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Current Work by Resource"
            value={cwResourceFilter}
            onChange={(e) => setCwResourceFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
          >
            <option value="">All Resources</option>
            {cwResources.map((r) => (
              <option key={r.documentId} value={r.documentId}>
                {r.displayName || r.user?.email || r.documentId}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Current Work by Task Status"
            value={cwStatusFilter}
            onChange={(e) => setCwStatusFilter(e.target.value as '' | V2TaskStatus)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
          >
            <option value="">All Task Statuses</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="BLOCKED">BLOCKED</option>
            <option value="TODO">TODO</option>
            <option value="IN_REVIEW">IN_REVIEW</option>
          </select>

          <select
            aria-label="Filter by Current Focus Selection"
            value={cwFocusFilter}
            onChange={(e) => setCwFocusFilter(e.target.value as 'ALL' | 'SELECTED' | 'NONE')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
          >
            <option value="ALL">Focus: All Entries</option>
            <option value="SELECTED">Focus Selected Only</option>
            <option value="NONE">No Current Focus Selected</option>
          </select>
        </div>

        {filteredCurrentWork.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            No matching Resource project allocations found.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredCurrentWork.map((cw, idx) => (
              <div
                key={`${cw.resource?.documentId}-${cw.project?.documentId}-${idx}`}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 transition duration-150 hover:border-indigo-300 hover:bg-white hover:shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link
                      href={cw.resource?.documentId ? `/manager/resources/${cw.resource.documentId}` : '/manager/resources'}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      <RoleIconBadge membershipType="RESOURCE" size="xs" />
                      <span>{cw.resource?.displayName || cw.resource?.user?.email || 'Resource'}</span>
                    </Link>
                    <p className="text-xs text-slate-600">
                      {cw.project ? `${cw.project.projectKey} — ${cw.project.name}` : 'Project'} •{' '}
                      {cw.responsibility}
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                    {cw.allocationStatus}
                  </span>
                </div>

                <div className="mt-3 rounded-md border border-slate-200 bg-white p-3">
                  {cw.currentFocusTask ? (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/manager/tasks/${cw.currentFocusTask.taskDocumentId}`}
                          className="text-xs font-semibold text-indigo-700 hover:underline"
                        >
                          Focus: {cw.currentFocusTask.title}
                        </Link>
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">
                          {cw.currentFocusTask.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Last updated:{' '}
                        {formatTimestamp(
                          cw.currentFocusTask.updatedAt || cw.lastActivityAt
                        )}
                      </p>
                    </>
                  ) : (
                    <p className="text-xs font-medium text-slate-500">No current task selected</p>
                  )}

                  {cw.otherAssignedTasks.length > 0 && (
                    <div className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                      Other assigned:{' '}
                      {cw.otherAssignedTasks.slice(0, 3).map((t, tIdx) => (
                        <span key={t.assignmentDocumentId}>
                          {tIdx > 0 ? ', ' : ''}
                          <Link
                            href={`/manager/tasks/${t.taskDocumentId}`}
                            className="hover:text-indigo-600 hover:underline"
                          >
                            {t.title} ({t.status})
                          </Link>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Project Progress */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Project Progress</h2>
          <Link
            href="/manager/projects"
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            All Projects &rarr;
          </Link>
        </div>

        {projectOverview.items.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No projects created yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-semibold">Project</th>
                  <th className="py-2 pr-4 font-semibold">Status / Priority</th>
                  <th className="py-2 pr-4 font-semibold">Planned Dates</th>
                  <th className="py-2 pr-4 font-semibold">Tasks &amp; Progress</th>
                  <th className="py-2 pr-4 font-semibold">Dependencies</th>
                  <th className="py-2 font-semibold">Managers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {projectOverview.items.map((p) => (
                  <tr key={p.documentId}>
                    <td className="py-3 pr-4">
                      <Link
                        href={`/manager/projects/${p.documentId}`}
                        className="font-semibold text-slate-900 hover:text-indigo-600"
                      >
                        {p.projectKey} — {p.name}
                      </Link>
                      {p.overdueTaskCount > 0 && (
                        <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700">
                          {p.overdueTaskCount} overdue
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="font-medium">{p.status}</span> • {p.priority}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      {p.plannedStartDate || '—'} &rarr; {p.targetEndDate || '—'}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="font-semibold text-slate-800">
                        {p.completedTaskCount} / {p.totalTaskCount} tasks completed
                      </span>
                      {(p.blockedTaskCount ?? 0) > 0 && (
                        <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700">
                          {p.blockedTaskCount} blocked
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4">{p.outstandingDependencyCount} open</td>
                    <td className="py-3">
                      {p.managers.length > 0
                        ? p.managers.map((m) => m.displayName).join(', ')
                        : 'Unassigned'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {projectOverview.upcomingDeadlines.length > 0 && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
            <strong>Upcoming Deadlines (next 14 days):</strong>{' '}
            {projectOverview.upcomingDeadlines
              .map((p) => `${p.projectKey} (${p.targetEndDate})`)
              .join(', ')}
          </div>
        )}
      </section>

      {/* Resource Assignments */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Resource Assignments</h2>
          <Link
            href="/manager/allocations"
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Manage Assignments &rarr;
          </Link>
        </div>

        {resourceOverview.inactiveWithUnresolvedAllocations.length > 0 && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <strong>Attention:</strong>{' '}
            {resourceOverview.inactiveWithUnresolvedAllocations
              .map((item) => `${item.membership.displayName} (${item.unresolvedAllocationCount} open allocations)`)
              .join(', ')}{' '}
            have inactive memberships with unresolved allocations.
          </div>
        )}

        {resourceOverview.items.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No active Resources in the company yet.</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {resourceOverview.items.map((r) => (
              <div
                key={r.membership.documentId}
                className="rounded-lg border border-slate-200 p-4 transition duration-150 hover:border-emerald-300 hover:bg-emerald-50/20 hover:shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/manager/resources/${r.membership.documentId}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-indigo-600"
                  >
                    <RoleIconBadge membershipType="RESOURCE" size="xs" />
                    <span>{r.membership.displayName || r.membership.user?.email}</span>
                  </Link>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    {r.activeProjectsCount} active project{r.activeProjectsCount === 1 ? '' : 's'}
                  </span>
                </div>

                {r.currentProjects.length > 0 ? (
                  <ul className="mt-3 space-y-1 text-xs text-slate-600">
                    {r.currentProjects.map((cp, idx) => (
                      <li key={idx}>
                        <span className="font-medium text-slate-800">{cp.projectKey}</span> —{' '}
                        {cp.responsibility} ({cp.status})
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-xs text-slate-500">No active current-date assignments.</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tasks & Dependencies Highlights */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Overdue &amp; Blocked Tasks
          </h2>
          {taskDependencyOverview.overdueTasks.length === 0 &&
          taskDependencyOverview.blockedTasks.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">
              No overdue or dependency-blocked tasks right now.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5 text-xs">
              {taskDependencyOverview.overdueTasks.map((t) => (
                <div
                  key={`od-${t.documentId}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/50 p-3"
                >
                  <div>
                    <Link
                      href={`/manager/tasks/${t.documentId}`}
                      className="font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {t.title}
                    </Link>
                    <p className="text-slate-600">
                      {t.project?.projectKey} • Due {t.plannedDueDate} • {t.status}
                    </p>
                  </div>
                  <TaskScheduleBadge
                    state={t.scheduleState ?? 'OVERDUE'}
                    label={t.scheduleStateLabel}
                  />
                </div>
              ))}
              {taskDependencyOverview.blockedTasks.map((bt) => (
                <div
                  key={`bl-${bt.documentId}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3"
                >
                  <div>
                    <Link
                      href={`/manager/tasks/${bt.documentId}`}
                      className="font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {bt.title}
                    </Link>
                    <p className="text-slate-600">
                      Blocked by {bt.blockingDependency.category} (
                      {bt.blockingDependency.status})
                    </p>
                  </div>
                  <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                    Blocked
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">
            Unresolved Dependencies &amp; Affected Projects
          </h2>
          {taskDependencyOverview.dependencies.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No unresolved project dependencies.</p>
          ) : (
            <div className="mt-3 space-y-2.5 text-xs">
              {taskDependencyOverview.dependencies.slice(0, 6).map((d) => (
                <div
                  key={d.documentId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"
                >
                  <div>
                    <Link
                      href={
                        d.dependentTask
                          ? `/manager/tasks/${d.dependentTask.documentId}`
                          : '/manager/tasks'
                      }
                      className="font-semibold text-slate-900 hover:text-indigo-600"
                    >
                      {d.dependentTask?.title || d.externalTitle || 'Dependency'}
                    </Link>
                    <p className="text-slate-600">
                      {d.project?.projectKey} • {d.category}
                      {d.relationshipType ? ` (${d.relationshipType})` : ''}
                      {d.predecessorTask ? ` <- ${d.predecessorTask.title}` : ''}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold ${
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
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Daily Updates (Read-Only) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Recent Daily Updates</h2>
            <p className="text-xs text-slate-500">
              Submitted today: {dailyUpdatesOverview.submittedTodayCount} (Read-only)
            </p>
          </div>
          <Link
            href="/manager/daily-updates"
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            All Updates &rarr;
          </Link>
        </div>
        {dailyUpdatesOverview.recentUpdates.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">No daily updates submitted yet.</p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
            {dailyUpdatesOverview.recentUpdates.slice(0, 6).map((u) => (
              <Link
                key={u.documentId}
                href={`/manager/daily-updates/${u.documentId}`}
                className="block rounded-lg border border-slate-200 p-3 transition duration-150 hover:border-indigo-300 hover:bg-indigo-50/20 hover:shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                    <RoleIconBadge membershipType="RESOURCE" size="xs" />
                    <span>{u.resourceMembership?.displayName || 'Resource'}</span>
                  </span>
                  <span className="text-slate-500">
                    {u.updateDate} • {u.project ? u.project.projectKey : 'General'} • {u.status}
                  </span>
                </div>
                <p className="mt-1 line-clamp-1 text-slate-700">Done: {u.completedWork}</p>
                <p className="line-clamp-1 text-slate-500">Plan: {u.plannedWork}</p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
