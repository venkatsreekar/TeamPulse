'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatCalendarDate, formatTimestamp } from '@/lib/format';
import { RoleIconBadge } from './Badges';

interface SimplifiedResourceDashboard {
  asOfDate: string;
  company: { name: string } | null;
  membership: { displayName: string } | null;
  myOverview: {
    activeProjectsCount: number;
    upcomingAssignmentsCount: number;
    completedAssignmentsCount: number;
    submittedUpdatesTodayCount: number;
    openIssuesCount: number;
    issuesWithManagerReplyCount: number;
  };
  myProjects: Array<{
    documentId: string;
    responsibility: string;
    status: string;
    plannedStartDate: string | null;
    plannedEndDate: string | null;
    project: {
      documentId: string;
      name: string;
      projectKey: string;
      status: string;
      plannedStartDate: string | null;
      targetEndDate: string | null;
    } | null;
  }>;
  todayWork: {
    updates: Array<{
      documentId: string;
      updateDate: string;
      completedWork: string;
      plannedWork: string;
      additionalNotes: string | null;
      issuesOrAssistanceNeeded: string | null;
      status: string;
      isGeneral: boolean;
      project: { documentId: string; name: string; projectKey: string } | null;
    }>;
  };
  myIssues: Array<{
    documentId: string;
    title: string;
    severity: string;
    status: string;
    updatedAt: string | null;
    project: { documentId: string; name: string; projectKey: string } | null;
    latestManagerResponse: {
      body: string;
      authorName: string;
      createdAt: string | null;
    } | null;
  }>;
  knowledgeBase: {
    recentPublishedArticles: Array<{
      documentId: string;
      title: string;
      category: string;
      summary: string | null;
      articlePublishedAt: string | null;
    }>;
  };
}

function ResourceSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading your dashboard">
      <div className="h-32 animate-pulse rounded-3xl border border-slate-200 bg-white" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-3xl border border-slate-200 bg-white" />
    </div>
  );
}

const RES_STATUS_STYLE: Record<string, { label: string; pill: string; dot: string }> = {
  PLANNING: { label: 'Planning', pill: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
  ACTIVE: { label: 'Active', pill: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  COMPLETED: { label: 'Completed', pill: 'bg-violet-50 text-violet-700', dot: 'bg-violet-500' },
  ON_HOLD: { label: 'On hold', pill: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  ARCHIVED: { label: 'Archived', pill: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
};

function getInitials(text: string): string {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export default function ResourceDashboardView() {
  const [data, setData] = useState<SimplifiedResourceDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [sortOrder, setSortOrder] = useState<'name' | 'status'>('name');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/dashboard/resource', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data) {
        throw new Error(
          typeof json.error === 'string'
            ? json.error
            : json.error?.message || 'Unable to load your dashboard'
        );
      }
      setData(json.data as SimplifiedResourceDashboard);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Unable to load your dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadDashboard());
  }, [loadDashboard]);

  const filteredMyProjects = useMemo(() => {
    const items = (data?.myProjects ?? []).filter((a) => Boolean(a.project));
    const filtered = statusFilter ? items.filter((a) => a.project?.status === statusFilter) : items;
    const sorted = [...filtered];
    if (sortOrder === 'status') {
      sorted.sort((a, b) => (a.project?.status || '').localeCompare(b.project?.status || ''));
    } else {
      sorted.sort((a, b) => (a.project?.name || '').localeCompare(b.project?.name || ''));
    }
    return sorted;
  }, [data?.myProjects, statusFilter, sortOrder]);

  if (loading) return <ResourceSkeleton />;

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

  const { asOfDate, company, membership, myOverview, myProjects, todayWork, myIssues, knowledgeBase } = data;

  return (
    <div className="space-y-6">
      {/* Friendly Hero with 2 Clear Primary Buttons */}
      <section className="rounded-3xl border border-emerald-100 bg-gradient-to-br from-white via-emerald-50/50 to-sky-50/40 p-6 shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <RoleIconBadge membershipType="RESOURCE" size="sm" />
              <span className="rounded-full bg-emerald-100/80 px-3 py-1 text-[11px] font-semibold text-emerald-800">
                {company?.name || 'Team Pulse'} • {asOfDate}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Hi, {membership?.displayName || 'there'}!
            </h1>
            <p className="max-w-xl text-sm text-slate-600">
              Share what you worked on today, check your assigned projects, or let your manager know if you&apos;re stuck.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/resource/daily-updates"
              className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              Write Today&apos;s Update
            </Link>
            <Link
              href="/resource/issues"
              className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-semibold text-rose-600 shadow-xs transition hover:bg-rose-50"
            >
              Report a Problem
            </Link>
          </div>
        </div>
      </section>

      {/* 3 Simple Stats */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link
          href="/resource/my-projects"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300"
        >
          <p className="text-xs font-semibold text-slate-500">My Projects</p>
          <p className="mt-1.5 text-3xl font-bold text-slate-900">
            {myOverview.activeProjectsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Active assignments</p>
        </Link>

        <Link
          href="/resource/daily-updates"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300"
        >
          <p className="text-xs font-semibold text-slate-500">Today&apos;s Update</p>
          <p className="mt-1.5 text-3xl font-bold text-emerald-700">
            {myOverview.submittedUpdatesTodayCount > 0 ? 'Done' : 'Not yet'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {myOverview.submittedUpdatesTodayCount > 0
              ? `${myOverview.submittedUpdatesTodayCount} sent today`
              : 'Takes less than a minute →'}
          </p>
        </Link>

        <Link
          href="/resource/issues"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-rose-300"
        >
          <p className="text-xs font-semibold text-slate-500">Open Problems</p>
          <p className={`mt-1.5 text-3xl font-bold ${myOverview.openIssuesCount > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
            {myOverview.openIssuesCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {myOverview.issuesWithManagerReplyCount > 0
              ? `${myOverview.issuesWithManagerReplyCount} with Manager reply →`
              : 'Report if anything blocks you →'}
          </p>
        </Link>
      </section>

      {/* Projects Table + Needs Attention + Recent Activity */}
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">Projects</h2>
            <p className="text-xs text-slate-500">Your assigned projects across the workspace</p>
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
              onChange={(e) => setSortOrder(e.target.value as 'name' | 'status')}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs focus:border-indigo-400 focus:outline-none"
            >
              <option value="name">Sort: Project name</option>
              <option value="status">Sort: Status</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-8">
            {filteredMyProjects.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Your Manager hasn&apos;t assigned you to a matching project yet.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-100 text-left">
                    <thead className="bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Project</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Responsibility</th>
                        <th className="px-4 py-3">Timeline</th>
                        <th className="px-4 py-3 text-right">
                          <span className="sr-only">Open</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredMyProjects.slice(0, 6).map((a) => {
                        const proj = a.project!;
                        const st = RES_STATUS_STYLE[proj.status] ?? RES_STATUS_STYLE.PLANNING;
                        const start = a.plannedStartDate || proj.plannedStartDate;
                        const end = a.plannedEndDate || proj.targetEndDate;
                        const timeline =
                          start || end
                            ? `${start ? formatCalendarDate(start) : '—'} – ${end ? formatCalendarDate(end) : '—'}`
                            : '—';
                        return (
                          <tr key={a.documentId} className="group transition hover:bg-slate-50/70">
                            <td className="px-5 py-3.5">
                              <Link
                                href={`/resource/projects/${proj.documentId}`}
                                className="flex items-center gap-3"
                              >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-xs font-bold text-blue-600">
                                  {getInitials(proj.name)}
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-blue-600">
                                    {proj.name}
                                  </p>
                                  <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                                    {proj.projectKey}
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
                            <td className="max-w-[200px] truncate px-4 py-3.5 text-xs font-medium text-slate-700">
                              {a.responsibility}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-xs text-slate-500">
                              {timeline}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-right">
                              <Link
                                href={`/resource/projects/${proj.documentId}`}
                                aria-label={`Open ${proj.name}`}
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
                    Showing {Math.min(6, filteredMyProjects.length)} of {myProjects.length} projects
                  </span>
                  <Link
                    href="/resource/my-projects"
                    className="font-semibold text-blue-600 hover:text-blue-800"
                  >
                    View all projects →
                  </Link>
                </div>
              </>
            )}
          </section>

          <div className="space-y-5 lg:col-span-4">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Needs attention</h3>
                <span className="text-xs font-medium text-slate-400">
                  {(myOverview.openIssuesCount > 0 ? 1 : 0) +
                    (myOverview.activeProjectsCount > 0 && myOverview.submittedUpdatesTodayCount === 0
                      ? 1
                      : 0)}{' '}
                  item(s)
                </span>
              </div>
              {myOverview.openIssuesCount === 0 &&
              !(myOverview.activeProjectsCount > 0 && myOverview.submittedUpdatesTodayCount === 0) ? (
                <p className="mt-3 text-xs text-slate-500">
                  All caught up. No pending updates or open problems right now.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-slate-100">
                  {myOverview.openIssuesCount > 0 && (
                    <Link
                      href="/resource/issues"
                      className="flex items-start gap-3 py-3 transition hover:opacity-80 first:pt-1"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-xs font-bold text-amber-600">
                        !
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          Open reported problems
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {myOverview.openIssuesCount} open problem
                          {myOverview.openIssuesCount === 1 ? '' : 's'} awaiting resolution.
                        </p>
                      </div>
                    </Link>
                  )}
                  {myOverview.activeProjectsCount > 0 &&
                    myOverview.submittedUpdatesTodayCount === 0 && (
                      <Link
                        href="/resource/daily-updates"
                        className="flex items-start gap-3 py-3 transition hover:opacity-80 last:pb-0"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-xs font-bold text-orange-600">
                          ◷
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            Daily update pending
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            You haven&apos;t submitted today&apos;s project update yet.
                          </p>
                        </div>
                      </Link>
                    )}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">Recent activity</h3>
              {todayWork.updates.length === 0 && myIssues.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">No recent updates or issue activity yet.</p>
              ) : (
                <div className="mt-3 space-y-3.5">
                  {todayWork.updates.slice(0, 3).map((u) => (
                    <Link
                      key={u.documentId}
                      href={`/resource/daily-updates/${u.documentId}`}
                      className="flex items-start gap-3 transition hover:opacity-80"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-bold text-blue-600">
                        {getInitials(membership?.displayName || 'Me')}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          Submitted daily update
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {u.updateDate} • {u.project?.name || 'Project'}
                        </p>
                      </div>
                    </Link>
                  ))}
                  {myIssues.slice(0, 2).map((iss) => (
                    <Link
                      key={iss.documentId}
                      href={`/resource/issues/${iss.documentId}`}
                      className="flex items-start gap-3 transition hover:opacity-80"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-bold text-blue-600">
                        {getInitials(iss.latestManagerResponse?.authorName || iss.project?.name || 'IS')}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">
                          {iss.latestManagerResponse
                            ? `${iss.latestManagerResponse.authorName} replied on "${iss.title}"`
                            : `Reported "${iss.title}"`}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {formatTimestamp(iss.updatedAt)} • {iss.project?.name || 'Project'}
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

      {/* Today's Update & Reported Issues */}
      <div className="grid items-start gap-6 lg:grid-cols-2">

        {/* Today's Work */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Your Update Today</h2>
            <Link href="/resource/daily-updates" className="text-xs font-semibold text-blue-600 hover:underline">
              Write / edit →
            </Link>
          </div>
          {todayWork.updates.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
              <p className="text-xs font-semibold text-slate-700">No update posted today yet</p>
              <p className="mt-1 text-xs text-slate-500">Let your Manager know what you completed and what&apos;s next.</p>
              <Link
                href="/resource/daily-updates"
                className="mt-3 inline-flex rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Write Today&apos;s Update
              </Link>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {todayWork.updates.map((u) => (
                <div
                  key={u.documentId}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {u.project ? u.project.name : 'General Update'}
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                      {u.status}
                    </span>
                  </div>
                  <p className="mt-2 text-slate-700">
                    <strong>Done:</strong> {u.completedWork}
                  </p>
                  <p className="mt-1 text-slate-700">
                    <strong>Next:</strong> {u.plannedWork}
                  </p>
                  {u.issuesOrAssistanceNeeded && (
                    <p className="mt-1.5 rounded-lg bg-amber-50 p-2 text-amber-900">
                      <strong>Help needed:</strong> {u.issuesOrAssistanceNeeded}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Reported Issues & Manager Replies */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">My Reported Problems</h2>
          <Link href="/resource/issues" className="text-xs font-semibold text-blue-600 hover:underline">
            View all / report →
          </Link>
        </div>
        {myIssues.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            All smooth! If anything blocks you on a project, click <strong>Report a Problem</strong> above.
          </p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {myIssues.map((iss) => (
              <Link
                key={iss.documentId}
                href={`/resource/issues/${iss.documentId}`}
                className="block rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs transition hover:border-blue-300 hover:bg-white"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {iss.project?.name ? `${iss.project.name}: ` : ''}
                    {iss.title}
                  </span>
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">
                    {iss.status}
                  </span>
                </div>
                {iss.latestManagerResponse && (
                  <p className="mt-2 rounded-xl bg-white p-2.5 text-slate-700 ring-1 ring-slate-200">
                    <strong>{iss.latestManagerResponse.authorName}:</strong>{' '}
                    {iss.latestManagerResponse.body}
                  </p>
                )}
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Updated {formatTimestamp(iss.updatedAt)}
                </p>
              </Link>
            ))}
          </div>
        )}
        </section>
      </div>

      {/* Knowledge Base */}
      {knowledgeBase.recentPublishedArticles.length > 0 && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Project KT Docs &amp; Videos</h2>
            <Link href="/resource/knowledge" className="text-xs font-semibold text-blue-600 hover:underline">
              Browse all →
            </Link>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {knowledgeBase.recentPublishedArticles.map((a) => (
              <Link
                key={a.documentId}
                href={`/resource/knowledge/${a.documentId}`}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs transition hover:border-blue-300 hover:bg-white"
              >
                <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-blue-700 ring-1 ring-slate-200">
                  {a.category}
                </span>
                <p className="mt-2 font-bold text-slate-900">{a.title}</p>
                {a.summary && <p className="mt-1 line-clamp-2 text-slate-600">{a.summary}</p>}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
