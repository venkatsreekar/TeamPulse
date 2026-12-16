'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatCalendarDate, formatTimestamp, getUserDisplayName, getUserInitials } from '@/lib/format';
import type { DashboardSummary, SanitizedUser } from '@/types/teampulse';
import { InactiveBadge } from './Badges';
import { RefreshIcon } from './Icons';

interface DashboardViewProps {
  user: SanitizedUser;
}

const ENTITY_LABELS: Record<string, { label: string; style: string }> = {
  task: { label: 'Task', style: 'bg-blue-50 text-blue-700' },
  'daily-update': { label: 'Standup', style: 'bg-indigo-50 text-indigo-700' },
  blocker: { label: 'Blocker', style: 'bg-rose-50 text-rose-700' },
  'knowledge-article': { label: 'Knowledge', style: 'bg-emerald-50 text-emerald-700' },
};

function computePercent(value: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((value / total) * 100);
}

export default function DashboardView({ user }: DashboardViewProps) {
  const router = useRouter();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard/summary', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data) {
        setError(json.error || 'Failed to load dashboard metrics.');
        return;
      }
      setError(null);
      setSummary(json.data as DashboardSummary);
    } catch {
      setError('Unable to reach the server while loading dashboard metrics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  const handleRefresh = useCallback(
    (initialLoad = false) => {
      if (initialLoad) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setError(null);
      void fetchSummary();
    },
    [fetchSummary]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/dashboard/summary', { cache: 'no-store' });
        if (cancelled) return;
        if (res.status === 401) {
          router.replace('/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !json.data) {
          setError(json.error || 'Failed to load dashboard metrics.');
          return;
        }
        setError(null);
        setSummary(json.data as DashboardSummary);
      } catch {
        if (!cancelled) {
          setError('Unable to reach the server while loading dashboard metrics.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="tp-glass-panel h-28 animate-pulse p-5"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="tp-glass-panel h-64 animate-pulse lg:col-span-2" />
          <div className="tp-glass-panel h-64 animate-pulse" />
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="tp-glass-panel h-72 animate-pulse" />
          <div className="tp-glass-panel h-72 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="tp-glass-card border-rose-200/80 p-6">
        <h2 className="text-base font-semibold text-slate-900">Unable to load dashboard</h2>
        <p className="mt-1 text-sm text-rose-700">{error || 'Unexpected response from server.'}</p>
        <button
          type="button"
          onClick={() => handleRefresh(true)}
          className="tp-btn-primary mt-4 gap-2"
        >
          <RefreshIcon />
          Retry
        </button>
      </div>
    );
  }

  const isTeamScope = summary.scope === 'team';
  const { taskCounts, blockerCounts } = summary;

  const kpiCards = isTeamScope
    ? [
        {
          label: 'Total Tasks',
          value: taskCounts.total,
          subtext: `${taskCounts.inProgress} in progress`,
          bg: 'bg-gradient-to-br from-blue-50/85 via-white/75 to-white/65',
          border: 'border-blue-200/70',
        },
        {
          label: 'Active Team Members',
          value: summary.activeTeamMembers ?? 0,
          subtext: 'Excluding inactive accounts',
          bg: 'bg-gradient-to-br from-indigo-50/85 via-white/75 to-white/65',
          border: 'border-indigo-200/70',
        },
        {
          label: 'Completed Tasks',
          value: taskCounts.completed,
          subtext: `${computePercent(taskCounts.completed, taskCounts.total)}% completion rate`,
          bg: 'bg-gradient-to-br from-emerald-50/85 via-white/75 to-white/65',
          border: 'border-emerald-200/70',
        },
        {
          label: 'Unresolved Blockers',
          value: blockerCounts.unresolved,
          subtext: `${blockerCounts.open} open · ${blockerCounts.inProgress} in progress`,
          bg: 'bg-gradient-to-br from-rose-50/85 via-white/75 to-white/65',
          border: 'border-rose-200/70',
        },
      ]
    : [
        {
          label: 'Assigned Tasks',
          value: taskCounts.total,
          subtext: `${taskCounts.toDo} to do`,
          bg: 'bg-gradient-to-br from-blue-50/85 via-white/75 to-white/65',
          border: 'border-blue-200/70',
        },
        {
          label: 'In Progress',
          value: taskCounts.inProgress,
          subtext: `${taskCounts.review} under review`,
          bg: 'bg-gradient-to-br from-indigo-50/85 via-white/75 to-white/65',
          border: 'border-indigo-200/70',
        },
        {
          label: 'Completed Tasks',
          value: taskCounts.completed,
          subtext: `${computePercent(taskCounts.completed, taskCounts.total)}% completed`,
          bg: 'bg-gradient-to-br from-emerald-50/85 via-white/75 to-white/65',
          border: 'border-emerald-200/70',
        },
        {
          label: 'My Blockers',
          value: blockerCounts.unresolved,
          subtext: `${blockerCounts.total} reported or assigned`,
          bg: 'bg-gradient-to-br from-rose-50/85 via-white/75 to-white/65',
          border: 'border-rose-200/70',
        },
      ];

  const statusDistribution = [
    {
      label: 'To Do',
      count: taskCounts.toDo,
      pct: computePercent(taskCounts.toDo, taskCounts.total),
      dot: 'bg-slate-400',
      bar: 'bg-slate-200/80',
      line: 'bg-slate-400',
    },
    {
      label: 'In Progress',
      count: taskCounts.inProgress,
      pct: computePercent(taskCounts.inProgress, taskCounts.total),
      dot: 'bg-blue-600',
      bar: 'bg-blue-100',
      line: 'bg-blue-600',
    },
    {
      label: 'Review',
      count: taskCounts.review,
      pct: computePercent(taskCounts.review, taskCounts.total),
      dot: 'bg-amber-500',
      bar: 'bg-amber-100',
      line: 'bg-amber-500',
    },
    {
      label: 'Completed',
      count: taskCounts.completed,
      pct: computePercent(taskCounts.completed, taskCounts.total),
      dot: 'bg-emerald-500',
      bar: 'bg-emerald-100',
      line: 'bg-emerald-500',
    },
  ];

  // SVG donut math for Blocker Overview
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const blockerTotal = blockerCounts.total;
  const openArc = blockerTotal > 0 ? (blockerCounts.open / blockerTotal) * circumference : 0;
  const inProgressArc =
    blockerTotal > 0 ? (blockerCounts.inProgress / blockerTotal) * circumference : 0;
  const resolvedArc =
    blockerTotal > 0 ? (blockerCounts.resolved / blockerTotal) * circumference : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="tp-pill-surface inline-flex items-center px-3 py-1 text-xs font-medium text-slate-600">
            {isTeamScope ? 'Team-Wide Overview' : 'My Work Overview'} · Role:{' '}
            <strong className="ml-1 font-semibold text-slate-900">{user.role?.name}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/tasks"
            className="tp-btn-secondary text-xs font-semibold"
          >
            Go to Tasks
          </Link>
          <button
            type="button"
            onClick={() => handleRefresh(false)}
            disabled={refreshing}
            className="tp-btn-primary gap-1.5 px-3.5 py-2 text-xs"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Top 4 Pastel Glass KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className={`tp-glass-card-interactive rounded-2xl border ${card.border} ${card.bg} p-5 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.1)] backdrop-blur-md`}
          >
            <p className="text-xs font-medium text-slate-600">{card.label}</p>
            <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{card.value}</p>
            <p className="mt-1 text-xs text-slate-500">{card.subtext}</p>
          </div>
        ))}
      </section>

      {/* Middle Row: Task Status Distribution & Blocker Overview Donut */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="tp-glass-card p-6 lg:col-span-2">
          <div className="mb-5 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Task Status Distribution</h2>
              <p className="text-xs text-slate-500">
                Live breakdown across {taskCounts.total}{' '}
                {isTeamScope ? 'team tasks' : 'assigned tasks'}
              </p>
            </div>
            <Link href="/tasks" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
              View Tasks →
            </Link>
          </div>

          {taskCounts.total === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300/70 bg-white/45 text-center">
              <p className="text-sm font-medium text-slate-600">No tasks recorded yet</p>
              <p className="mt-1 text-xs text-slate-400">
                {isTeamScope
                  ? 'Create a task on the Tasks screen to see progress here.'
                  : 'Tasks assigned to you will appear here automatically.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {statusDistribution.map((item) => (
                <div key={item.label} className="flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                      <span className={`h-2 w-2 rounded-full ${item.dot}`} />
                      <span>{item.label}</span>
                    </div>
                    <p className="mt-1.5 text-2xl font-bold text-slate-900">{item.pct}%</p>
                    <p className="text-xs text-slate-400">
                      {item.count} {item.count === 1 ? 'task' : 'tasks'}
                    </p>
                  </div>
                  <div className="mt-4 h-24 w-full overflow-hidden rounded-xl bg-slate-100/80 flex items-end">
                    <div
                      className={`w-full rounded-xl ${item.bar} relative transition-all`}
                      style={{ height: `${Math.max(item.pct, item.count > 0 ? 18 : 0)}%` }}
                    >
                      <div className={`h-full w-1 rounded-l-xl ${item.line}`} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="tp-glass-card p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Blocker Status</h2>
              <p className="text-xs text-slate-500">
                {isTeamScope ? 'All reported blockers' : 'Reported or assigned to you'}
              </p>
            </div>
          </div>

          <div className="flex flex-col items-center justify-center py-2">
            <div className="relative h-36 w-36">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 132 132">
                <circle
                  cx="66"
                  cy="66"
                  r={radius}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.22)"
                  strokeWidth="16"
                />
                {blockerTotal > 0 && (
                  <>
                    <circle
                      cx="66"
                      cy="66"
                      r={radius}
                      fill="none"
                      stroke="#1D4ED8"
                      strokeWidth="16"
                      strokeDasharray={`${openArc} ${circumference}`}
                      strokeDashoffset={0}
                    />
                    <circle
                      cx="66"
                      cy="66"
                      r={radius}
                      fill="none"
                      stroke="#60A5FA"
                      strokeWidth="16"
                      strokeDasharray={`${inProgressArc} ${circumference}`}
                      strokeDashoffset={-openArc}
                    />
                    <circle
                      cx="66"
                      cy="66"
                      r={radius}
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="16"
                      strokeDasharray={`${resolvedArc} ${circumference}`}
                      strokeDashoffset={-(openArc + inProgressArc)}
                    />
                  </>
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-slate-900">{blockerTotal}</span>
                <span className="text-[11px] font-medium text-slate-400">Total</span>
              </div>
            </div>

            <div className="mt-4 grid w-full grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl border border-white/85 bg-white/65 p-2 shadow-2xs">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <span className="h-2 w-2 rounded-full bg-blue-700" />
                  Open
                </span>
                <p className="mt-0.5 font-semibold text-slate-900">{blockerCounts.open}</p>
              </div>
              <div className="rounded-xl border border-white/85 bg-white/65 p-2 shadow-2xs">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <span className="h-2 w-2 rounded-full bg-blue-400" />
                  Active
                </span>
                <p className="mt-0.5 font-semibold text-slate-900">{blockerCounts.inProgress}</p>
              </div>
              <div className="rounded-xl border border-white/85 bg-white/65 p-2 shadow-2xs">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Resolved
                </span>
                <p className="mt-0.5 font-semibold text-slate-900">{blockerCounts.resolved}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Team Standup Compliance Tracker (Admin & Team Lead only) */}
      {isTeamScope && summary.standupCompliance && (
        <section className="tp-glass-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Today&apos;s Standup Check-In
                </h2>
                <span className="rounded-full border border-slate-200/75 bg-white/75 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  {formatCalendarDate(summary.standupCompliance.date)} IST
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    summary.standupCompliance.missingDevelopers.length === 0
                      ? 'border-emerald-200/80 bg-emerald-50/85 text-emerald-700'
                      : 'border-amber-200/80 bg-amber-50/85 text-amber-700'
                  }`}
                >
                  {summary.standupCompliance.submittedTodayCount}/
                  {summary.standupCompliance.expectedDevelopers} Submitted
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {summary.standupCompliance.expectedDevelopers === 0
                  ? 'No active developers assigned to daily standups.'
                  : summary.standupCompliance.missingDevelopers.length === 0
                    ? 'All active developers have posted their daily standup update today.'
                    : `${summary.standupCompliance.missingDevelopers.length} active developer${
                        summary.standupCompliance.missingDevelopers.length > 1 ? 's have' : ' has'
                      } not posted today's standup yet.`}
              </p>
            </div>
            <Link
              href="/daily-updates"
              className="text-xs font-semibold text-blue-600 hover:text-blue-700"
            >
              View Standups →
            </Link>
          </div>

          {summary.standupCompliance.missingDevelopers.length > 0 && (
            <div className="mt-3.5 flex flex-wrap gap-2">
              {summary.standupCompliance.missingDevelopers.map((dev) => (
                <div
                  key={dev.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-xs"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-[10px] font-semibold text-amber-800">
                    {getUserInitials(dev)}
                  </span>
                  <span className="font-medium text-slate-900">{getUserDisplayName(dev)}</span>
                  <span className="text-[11px] text-amber-700">Pending</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Bottom Row: Recent Record Activity & Recent Daily Updates */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="tp-glass-card p-6">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Recent Record Activity</h2>
            <p className="text-xs text-slate-500">{summary.activityScopeNote}</p>
          </div>

          {summary.recentActivity.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300/70 bg-white/45 p-8 text-center">
              <p className="text-sm font-medium text-slate-600">No recent record activity yet</p>
              <p className="mt-1 text-xs text-slate-400">
                Updates to tasks, daily updates, blockers, and knowledge articles will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200/60">
              {summary.recentActivity.map((item) => {
                const badge = ENTITY_LABELS[item.entityType] ?? ENTITY_LABELS.task;
                return (
                  <li key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.style}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-xs font-medium capitalize text-slate-500">
                          {item.action}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-slate-900">{item.title}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span>by {getUserDisplayName(item.actor)}</span>
                        {item.actor?.blocked && <InactiveBadge />}
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatTimestamp(item.timestamp)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="tp-glass-card p-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isTeamScope ? 'Recent Daily Updates' : 'My Recent Daily Updates'}
              </h2>
              <p className="text-xs text-slate-500">
                Latest standup check-ins (Asia/Kolkata calendar dates)
              </p>
            </div>
          </div>

          {summary.recentDailyUpdates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300/70 bg-white/45 p-8 text-center">
              <p className="text-sm font-medium text-slate-600">No daily updates submitted yet</p>
              <p className="mt-1 text-xs text-slate-400">
                Daily standup updates will be listed here once submitted.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200/70 text-xs font-medium text-slate-500">
                    <th className="pb-2.5 pr-3">Member</th>
                    <th className="pb-2.5 pr-3">Date</th>
                    <th className="pb-2.5">Standup Blocker</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60">
                  {summary.recentDailyUpdates.map((update) => (
                    <tr key={update.documentId}>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-blue-200/70 bg-blue-50/90 text-xs font-semibold text-blue-700">
                            {getUserInitials(update.user)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-medium text-slate-900">
                                {getUserDisplayName(update.user)}
                              </span>
                              {update.user?.blocked && <InactiveBadge />}
                            </div>
                            <p className="truncate text-xs text-slate-500">
                              {update.user?.teamProfile?.designation || update.user?.email || 'Developer'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-xs text-slate-600">
                        {formatCalendarDate(update.date)}
                      </td>
                      <td className="py-3">
                        {update.hasBlockers ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200/80 bg-rose-50/85 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                            Has Blockers
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/85 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            On Track
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
