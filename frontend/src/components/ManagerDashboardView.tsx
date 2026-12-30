'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatCalendarDate, formatTimestamp } from '@/lib/format';

interface SimplifiedManagerDashboard {
  asOfDate: string;
  workspaceOverview: {
    company: { documentId: string; name: string; slug: string; status: string } | null;
    activeResourcesCount: number;
    inactiveResourcesCount: number;
    activeProjectsCount: number;
    completedProjectsCount: number;
    onHoldProjectsCount: number;
    planningProjectsCount: number;
  };
  projectOverview: {
    totalProjects: number;
    items: Array<{
      documentId: string;
      name: string;
      projectKey: string;
      status: string;
      priority: string;
      plannedStartDate: string | null;
      targetEndDate: string | null;
      assignedResourcesCount: number;
      openIssuesCount: number;
      latestActivityAt: string | null;
    }>;
  };
  dailyUpdatesOverview: {
    submittedTodayTotal: number;
    submittedTodayGeneralCount: number;
    submittedTodayProjectCount: number;
    expectedProjectUpdatesCount: number;
    missingUpdatesCount: number;
    missingUpdates: Array<{
      resourceMembership: { documentId: string | null; displayName: string };
      project: { documentId: string; name: string; projectKey: string };
      updateStatus: 'MISSING' | 'DRAFT';
    }>;
    recentUpdates: Array<{
      documentId: string;
      updateDate: string;
      completedWork: string;
      plannedWork: string;
      issuesOrAssistanceNeeded: string | null;
      submittedAt: string | null;
      isGeneral: boolean;
      resourceMembership: { displayName: string } | null;
      project: { documentId: string; name: string; projectKey: string } | null;
    }>;
  };
  projectIssuesOverview: {
    counts: {
      total: number;
      open: number;
      acknowledged: number;
      inProgress: number;
      resolved: number;
      closed: number;
      highOrCriticalOpen: number;
    };
    recentIssues: Array<{
      documentId: string;
      title: string;
      severity: string;
      status: string;
      createdAt: string | null;
      project: { documentId: string; name: string; projectKey: string } | null;
      reportedBy: { displayName: string } | null;
    }>;
  };
  recentActivity: Array<{
    id: string;
    type: string;
    timestamp: string;
    actorName: string;
    summary: string;
    href: string;
  }>;
}

const ISSUE_STATUS_BADGE: Record<string, string> = {
  OPEN: 'bg-rose-50 text-rose-700 border-rose-200',
  ACKNOWLEDGED: 'bg-amber-50 text-amber-800 border-amber-200',
  IN_PROGRESS: 'bg-sky-50 text-sky-700 border-sky-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-600 border-slate-200',
};

function friendlyStatus(status: string) {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()).replace(/\B\w+/g, (w) => w.toLowerCase());
}

const STATUS_STYLE: Record<string, { label: string; pill: string; dot: string }> = {
  PLANNING: {
    label: 'Planning',
    pill: 'bg-blue-50 text-blue-700',
    dot: 'bg-blue-500',
  },
  ACTIVE: {
    label: 'Active',
    pill: 'bg-emerald-50 text-emerald-700',
    dot: 'bg-emerald-500',
  },
  COMPLETED: {
    label: 'Completed',
    pill: 'bg-violet-50 text-violet-700',
    dot: 'bg-violet-500',
  },
  ON_HOLD: {
    label: 'On hold',
    pill: 'bg-amber-50 text-amber-700',
    dot: 'bg-amber-500',
  },
  ARCHIVED: {
    label: 'Archived',
    pill: 'bg-slate-100 text-slate-600',
    dot: 'bg-slate-400',
  },
};

function getInitials(text: string): string {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading dashboard">
      <div className="h-32 animate-pulse rounded-3xl border border-slate-200 bg-white" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-3xl border border-slate-200 bg-white" />
    </div>
  );
}

export default function ManagerDashboardView() {
  const [data, setData] = useState<SimplifiedManagerDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [sortOrder, setSortOrder] = useState<'recent' | 'name' | 'issues'>('recent');
  const [teamActivityTab, setTeamActivityTab] = useState<'updates' | 'issues'>('updates');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/dashboard/manager', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data) {
        throw new Error(
          typeof json.error === 'string'
            ? json.error
            : json.error?.message || 'Unable to load dashboard'
        );
      }
      setData(json.data as SimplifiedManagerDashboard);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Unable to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadDashboard());
  }, [loadDashboard]);

  const filteredProjects = useMemo(() => {
    const items = data?.projectOverview?.items ?? [];
    const filtered = statusFilter ? items.filter((p) => p.status === statusFilter) : items;
    const sorted = [...filtered];
    if (sortOrder === 'name') {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortOrder === 'issues') {
      sorted.sort((a, b) => b.openIssuesCount - a.openIssuesCount);
    } else {
      sorted.sort((a, b) => {
        const tA = a.latestActivityAt ? new Date(a.latestActivityAt).getTime() : 0;
        const tB = b.latestActivityAt ? new Date(b.latestActivityAt).getTime() : 0;
        return tB - tA;
      });
    }
    return sorted;
  }, [data?.projectOverview?.items, statusFilter, sortOrder]);

  const dedupedUpdates = useMemo(() => {
    const raw = data?.dailyUpdatesOverview?.recentUpdates ?? [];
    return Array.from(
      new Map(raw.filter((u) => Boolean(u.documentId)).map((u) => [u.documentId, u])).values()
    );
  }, [data?.dailyUpdatesOverview?.recentUpdates]);

  const dedupedIssues = useMemo(() => {
    const raw = data?.projectIssuesOverview?.recentIssues ?? [];
    return Array.from(
      new Map(raw.filter((i) => Boolean(i.documentId)).map((i) => [i.documentId, i])).values()
    );
  }, [data?.projectIssuesOverview?.recentIssues]);

  if (loading) return <DashboardSkeleton />;

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800">
        <h2 className="text-base font-semibold">We couldn&apos;t load your dashboard</h2>
        <p className="mt-1 text-sm">{error || 'Please try again in a moment.'}</p>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          className="mt-4 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
        >
          Try Again
        </button>
      </div>
    );
  }

  const {
    asOfDate,
    workspaceOverview,
    projectOverview,
    dailyUpdatesOverview,
    projectIssuesOverview,
    recentActivity,
  } = data;

  const totalOpenIssues =
    projectIssuesOverview.counts.open +
    projectIssuesOverview.counts.acknowledged +
    projectIssuesOverview.counts.inProgress;

  return (
    <div className="space-y-6">
      {/* Friendly Hero + Quick Actions */}
      <section className="rounded-3xl border border-blue-100 bg-gradient-to-br from-white via-blue-50/50 to-indigo-50/40 p-6 shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100/80 px-3 py-1 text-[11px] font-semibold text-blue-700">
              Manager Home • {asOfDate}
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {workspaceOverview.company?.name || 'Team Pulse'}
            </h1>
            <p className="max-w-xl text-sm text-slate-600">
              Everything your team is working on — projects, team members, daily updates, and reported problems — in one simple place.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/manager/projects"
              className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              + New Project
            </Link>
            <Link
              href="/manager/resources"
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-xs transition hover:border-blue-300 hover:bg-blue-50/40"
            >
              + Invite Member
            </Link>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            >
              Refresh
            </button>
          </div>
        </div>
      </section>

      {/* 4 Clear Summary Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/manager/resources"
          className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
        >
          <p className="text-xs font-semibold text-slate-500">Team Members</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {workspaceOverview.activeResourcesCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 group-hover:text-blue-600">
            {workspaceOverview.inactiveResourcesCount > 0
              ? `${workspaceOverview.inactiveResourcesCount} inactive • Manage team →`
              : 'View or invite members →'}
          </p>
        </Link>

        <Link
          href="/manager/projects"
          className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
        >
          <p className="text-xs font-semibold text-slate-500">Active Projects</p>
          <p className="mt-2 text-3xl font-bold text-emerald-700">
            {workspaceOverview.activeProjectsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500 group-hover:text-emerald-700">
            {workspaceOverview.completedProjectsCount} done • {workspaceOverview.onHoldProjectsCount} paused →
          </p>
        </Link>

        <Link
          href="/manager/daily-updates"
          className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md"
        >
          <p className="text-xs font-semibold text-slate-500">Today&apos;s Updates</p>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {dailyUpdatesOverview.submittedTodayTotal}
          </p>
          <p
            className={`mt-1 text-xs font-medium ${
              dailyUpdatesOverview.missingUpdatesCount > 0
                ? 'text-amber-700'
                : 'text-emerald-700'
            }`}
          >
            {dailyUpdatesOverview.missingUpdatesCount > 0
              ? `${dailyUpdatesOverview.missingUpdatesCount} still missing today →`
              : 'All expected updates in →'}
          </p>
        </Link>

        <Link
          href="/manager/issues"
          className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-rose-300 hover:shadow-md"
        >
          <p className="text-xs font-semibold text-slate-500">Open Issues</p>
          <p className={`mt-2 text-3xl font-bold ${totalOpenIssues > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
            {totalOpenIssues}
          </p>
          <p className="mt-1 text-xs text-slate-500 group-hover:text-rose-600">
            {projectIssuesOverview.counts.highOrCriticalOpen > 0
              ? `${projectIssuesOverview.counts.highOrCriticalOpen} urgent • Review now →`
              : 'No urgent blockers →'}
          </p>
        </Link>
      </section>

      {/* Projects Table + Needs Attention + Recent Activity */}
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">Projects</h2>
            <p className="text-xs text-slate-500">Current work across your workspace</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter projects by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs focus:border-indigo-400 focus:outline-none"
            >
              <option value="">All statuses</option>
              <option value="PLANNING">Planning</option>
              <option value="ACTIVE">Active</option>
              <option value="ON_HOLD">On hold</option>
              <option value="COMPLETED">Completed</option>
            </select>

            <select
              aria-label="Sort projects"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'recent' | 'name' | 'issues')}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs focus:border-indigo-400 focus:outline-none"
            >
              <option value="recent">Sort: Recently updated</option>
              <option value="name">Sort: Name (A-Z)</option>
              <option value="issues">Sort: Open issues</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* Left: Projects Table Card */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-8">
            {filteredProjects.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-slate-800">No projects match this filter</p>
                <p className="mt-1 text-xs text-slate-500">
                  Start by creating a project or clearing the status filter.
                </p>
                <Link
                  href="/manager/projects"
                  className="mt-4 inline-flex rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  + New Project
                </Link>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-100 text-left">
                    <thead className="bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Project</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Members</th>
                        <th className="px-4 py-3">Open Issues</th>
                        <th className="px-4 py-3">Timeline</th>
                        <th className="px-4 py-3 text-right">
                          <span className="sr-only">Open</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredProjects.slice(0, 6).map((p) => {
                        const st = STATUS_STYLE[p.status] ?? STATUS_STYLE.PLANNING;
                        const timeline =
                          p.plannedStartDate || p.targetEndDate
                            ? `${p.plannedStartDate ? formatCalendarDate(p.plannedStartDate) : '—'} – ${p.targetEndDate ? formatCalendarDate(p.targetEndDate) : '—'}`
                            : '—';
                        return (
                          <tr key={p.documentId} className="group transition hover:bg-slate-50/70">
                            <td className="px-5 py-3.5">
                              <Link
                                href={`/manager/projects/${p.documentId}`}
                                className="flex items-center gap-3"
                              >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-xs font-bold text-blue-600">
                                  {getInitials(p.name)}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-blue-600">
                                    {p.name}
                                  </p>
                                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                                    {p.projectKey}
                                  </p>
                                </div>
                              </Link>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${st.pill}`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                                {st.label}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-sm font-medium text-slate-700">
                              {p.assignedResourcesCount}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-sm font-semibold">
                              <span className={p.openIssuesCount > 0 ? 'text-rose-600' : 'text-slate-700'}>
                                {p.openIssuesCount}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500">
                              {timeline}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-right">
                              <Link
                                href={`/manager/projects/${p.documentId}`}
                                aria-label={`Open ${p.name}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              >
                                •••
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 bg-white px-5 py-3 text-xs">
                  <span className="text-slate-500">
                    Showing {Math.min(6, filteredProjects.length)} of {projectOverview.totalProjects} projects
                  </span>
                  <Link
                    href="/manager/projects"
                    className="font-semibold text-blue-600 hover:text-blue-800"
                  >
                    View all projects →
                  </Link>
                </div>
              </>
            )}
          </section>

          {/* Right: Needs Attention + Recent Activity */}
          <div className="space-y-5 lg:col-span-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Needs attention</h3>
                <span className="text-xs font-medium text-slate-400">
                  {(totalOpenIssues > 0 ? 1 : 0) + (dailyUpdatesOverview.missingUpdatesCount > 0 ? 1 : 0)}{' '}
                  {(totalOpenIssues > 0 ? 1 : 0) + (dailyUpdatesOverview.missingUpdatesCount > 0 ? 1 : 0) === 1
                    ? 'item'
                    : 'items'}
                </span>
              </div>
              {totalOpenIssues === 0 && dailyUpdatesOverview.missingUpdatesCount === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  Everything is on track. No open issues or pending updates right now.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-slate-100">
                  {totalOpenIssues > 0 && (
                    <Link
                      href={
                        projectIssuesOverview.recentIssues[0]?.documentId
                          ? `/manager/issues/${projectIssuesOverview.recentIssues[0].documentId}`
                          : '/manager/issues'
                      }
                      className="flex items-start gap-3 py-3 transition hover:opacity-80 first:pt-1"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-xs font-bold text-amber-600">
                        !
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          Issue reported -{' '}
                          {projectIssuesOverview.recentIssues[0]?.project?.name || 'Workspace'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {totalOpenIssues} open issue{totalOpenIssues === 1 ? '' : 's'} need
                          {totalOpenIssues === 1 ? 's' : ''} a review.
                        </p>
                      </div>
                    </Link>
                  )}
                  {dailyUpdatesOverview.missingUpdatesCount > 0 && (
                    <Link
                      href="/manager/daily-updates"
                      className="flex items-start gap-3 py-3 transition hover:opacity-80 last:pb-0"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-xs font-bold text-orange-600">
                        ◷
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          Daily updates pending
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {dailyUpdatesOverview.missingUpdatesCount} team member
                          {dailyUpdatesOverview.missingUpdatesCount === 1 ? '' : 's'} haven&apos;t
                          submitted today.
                        </p>
                      </div>
                    </Link>
                  )}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Recent activity</h3>
              {recentActivity.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  No activity yet — start by inviting a member or creating a project.
                </p>
              ) : (
                <div className="mt-3 space-y-3.5">
                  {recentActivity.slice(0, 5).map((act) => (
                    <Link
                      key={act.id}
                      href={act.href}
                      className="flex items-start gap-3 transition hover:opacity-80"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-bold text-blue-600">
                        {getInitials(act.actorName)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {act.actorName} {act.summary}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {formatTimestamp(act.timestamp)}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Team Activity — Unified Full-Width Tabbed Section */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Team Activity</h2>
            <p className="text-xs text-slate-500">
              Latest daily updates and reported project issues across your workspace.
            </p>
          </div>
          <Link
            href={teamActivityTab === 'updates' ? '/manager/daily-updates' : '/manager/issues'}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
          >
            View all {teamActivityTab === 'updates' ? 'daily updates' : 'reported issues'} →
          </Link>
        </div>

        {/* Horizontal Tab Bar */}
        <div
          role="tablist"
          aria-label="Team Activity"
          className="flex gap-6 border-b border-slate-200 px-6"
        >
          <button
            type="button"
            role="tab"
            aria-selected={teamActivityTab === 'updates'}
            onClick={() => setTeamActivityTab('updates')}
            className={`whitespace-nowrap border-b-2 py-2.5 text-xs font-semibold transition ${
              teamActivityTab === 'updates'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Daily Updates ({dedupedUpdates.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={teamActivityTab === 'issues'}
            onClick={() => setTeamActivityTab('issues')}
            className={`whitespace-nowrap border-b-2 py-2.5 text-xs font-semibold transition ${
              teamActivityTab === 'issues'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Reported Issues ({dedupedIssues.length})
          </button>
        </div>

        {/* Tab Content */}
        <div className="min-h-[320px]">
          {teamActivityTab === 'updates' ? (
          dedupedUpdates.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-slate-500">
              No daily updates submitted yet. They&apos;ll appear here as your team posts them.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {dedupedUpdates.map((u) => {
                const memberName = u.resourceMembership?.displayName || 'Member';
                const projectName = u.project?.name || 'Project';
                return (
                  <Link
                    key={u.documentId}
                    href={`/manager/daily-updates/${u.documentId}`}
                    className="flex flex-col gap-2 px-6 py-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-600">
                        {getInitials(memberName)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-semibold text-slate-900">{memberName}</span>
                          <span className="text-slate-300">•</span>
                          <span className="font-medium text-slate-700">{projectName}</span>
                          <span className="text-slate-300">•</span>
                          <span className="text-slate-500">{formatCalendarDate(u.updateDate)}</span>
                        </div>
                        <p className="mt-1 line-clamp-1 text-xs text-slate-600">
                          {u.completedWork}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-3 pl-12 text-xs sm:justify-end sm:pl-0">
                      <span className="text-[11px] text-slate-400">
                        {u.submittedAt ? formatTimestamp(u.submittedAt) : 'Submitted'}
                      </span>
                      <span className="font-semibold text-indigo-600">View →</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )
        ) : dedupedIssues.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-slate-500">
            All clear — no project issues have been reported by your team.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {dedupedIssues.map((iss) => {
              const reporterName = iss.reportedBy?.displayName || 'Member';
              const projectName = iss.project?.name || 'Project';
              return (
                <Link
                  key={iss.documentId}
                  href={`/manager/issues/${iss.documentId}`}
                  className="flex flex-col gap-2 px-6 py-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-50 text-xs font-bold text-amber-700">
                      {getInitials(reporterName)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">{iss.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="font-medium text-slate-700">{projectName}</span>
                        <span className="text-slate-300">•</span>
                        <span>Reported by {reporterName}</span>
                        <span className="text-slate-300">•</span>
                        <span>{formatTimestamp(iss.createdAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pl-12 text-xs sm:justify-end sm:pl-0">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
                      {friendlyStatus(iss.severity)}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                        ISSUE_STATUS_BADGE[iss.status] ?? ISSUE_STATUS_BADGE.OPEN
                      }`}
                    >
                      {friendlyStatus(iss.status)}
                    </span>
                    <span className="ml-1 font-semibold text-indigo-600">View →</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
        </div>
      </section>
    </div>
  );
}
