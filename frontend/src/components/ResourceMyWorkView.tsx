'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatTimestamp } from '@/lib/format';
import type { ResourceDashboardData, ResourceWithAvailability } from '@/types/teampulse';
import { RoleIconBadge } from './Badges';

export default function ResourceMyWorkView({
  mode = 'summary',
}: {
  mode?: 'summary' | 'allocations';
}) {
  const router = useRouter();
  const [profile, setProfile] = useState<ResourceWithAvailability | null>(null);
  const [dashboard, setDashboard] = useState<ResourceDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const endpoint = mode === 'summary' ? '/api/dashboard/resource' : '/api/resources/me';
    fetch(endpoint, { cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace('/resource/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !json.data) {
          setError(json.error || 'Failed to load your workload');
        } else if (mode === 'summary') {
          setDashboard(json.data as ResourceDashboardData);
        } else {
          setProfile(json.data as ResourceWithAvailability);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load your workload');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, router]);

  if (loading) {
    return (
      <div className="rounded-3xl bg-white/80 p-6 text-sm text-slate-500">
        {mode === 'summary' ? 'Loading your current work...' : 'Loading your allocations...'}
      </div>
    );
  }

  if (mode === 'summary') {
    if (error || !dashboard) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || 'Unable to load your current work'}
        </div>
      );
    }

    const { membership, personalOverview, myCurrentWork, myTasks } = dashboard;
    const activeTasks = myTasks.assignedTasks.filter(
      (t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED'
    );

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <RoleIconBadge membershipType="RESOURCE" size="sm" />
              <h2 className="text-xl font-bold text-slate-900">My Work &amp; Current Focus</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {membership?.displayName || 'Resource'} • Active tasks and current focus across your allocated projects
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/resource/my-work/tasks"
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
            >
              Manage Tasks &amp; Focus
            </Link>
            <Link
              href="/resource/my-work/allocations"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-slate-50"
            >
              View Allocations
            </Link>
          </div>
        </div>

        <section className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-3xl border border-slate-200/80 border-t-2 border-t-indigo-500/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="text-xs font-semibold text-slate-500">Assigned Tasks</span>
            <span className="mt-1 block text-2xl font-bold text-slate-900">
              {personalOverview.activeAssignedTaskCount}
            </span>
            <span className="text-xs text-indigo-600">
              {personalOverview.inProgressTaskCount} in progress
            </span>
          </div>
          <div className="rounded-3xl border border-slate-200/80 border-t-2 border-t-emerald-500/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="text-xs font-semibold text-slate-500">Completed Tasks</span>
            <span className="mt-1 block text-2xl font-bold text-emerald-700">
              {personalOverview.completedTaskCount}
            </span>
            <span className="text-xs text-slate-500">
              {personalOverview.overdueTaskCount} overdue
            </span>
          </div>
          <div className="rounded-3xl border border-slate-200/80 border-t-2 border-t-sky-500/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="text-xs font-semibold text-slate-500">Allocated Projects</span>
            <span className="mt-1 block text-2xl font-bold text-slate-900">
              {personalOverview.activeAllocationCount}
            </span>
            <span className="text-xs text-slate-500">
              {personalOverview.totalAllocatedPercent}% allocated
            </span>
          </div>
          <div className="rounded-3xl border border-slate-200/80 border-t-2 border-t-teal-500/80 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="text-xs font-semibold text-slate-500">Remaining Capacity</span>
            <span className="mt-1 block text-2xl font-bold text-emerald-700">
              {personalOverview.remainingCapacityPercent}%
            </span>
            <span className="text-xs text-slate-500">Available bandwidth</span>
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Current Focus by Project ({myCurrentWork.length})
              </h3>
              <p className="text-xs text-slate-500">
                One active focus task per allocated project.
              </p>
            </div>
            <Link
              href="/resource/my-work/tasks"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Change Focus &rarr;
            </Link>
          </div>
          {myCurrentWork.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No active project allocations found.</p>
          ) : (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {myCurrentWork.map((item) => (
                <div
                  key={item.allocationDocumentId}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs transition hover:border-indigo-300 hover:bg-white hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold text-indigo-700">
                        {item.project?.projectKey || 'PRJ'}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900">
                        {item.project?.name || 'Project'}
                      </h4>
                      <p className="text-slate-600">
                        {item.responsibility} • {item.allocationPercent}%
                      </p>
                    </div>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                      {item.allocationStatus}
                    </span>
                  </div>
                  <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                    {item.currentFocusTask ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`/resource/my-work/tasks/${item.currentFocusTask.taskDocumentId}`}
                            className="font-semibold text-indigo-700 hover:underline"
                          >
                            {item.currentFocusTask.title}
                          </Link>
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700">
                            {item.currentFocusTask.status} • {item.currentFocusTask.progressPercent}%
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Due: {item.currentFocusTask.plannedDueDate || '—'} • Updated{' '}
                          {formatTimestamp(item.currentFocusTask.updatedAt)}
                        </p>
                      </>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">No current task selected</span>
                        {item.assignedTasksCount > 0 && (
                          <Link
                            href="/resource/my-work/tasks"
                            className="font-semibold text-indigo-600 hover:underline"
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

        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">
              Active Assigned Tasks ({activeTasks.length})
            </h3>
            <Link
              href="/resource/my-work/tasks"
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              All Tasks &rarr;
            </Link>
          </div>
          {activeTasks.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No active tasks assigned to you right now.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {activeTasks.map((t) => (
                <Link
                  key={t.documentId}
                  href={`/resource/my-work/tasks/${t.documentId}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 transition hover:border-indigo-300 hover:bg-indigo-50/20"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{t.title}</p>
                    <p className="text-slate-500">
                      {t.project?.projectKey} • Due: {t.plannedDueDate || '—'} • {t.progressPercent}%
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {t.isOverdue && (
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-700">
                        Overdue
                      </span>
                    )}
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      {t.status}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        {error || 'Unable to load profile'}
      </div>
    );
  }

  const allocs = profile.allocations ?? [];
  const currentAllocs = allocs.filter((a) => a.status === 'ACTIVE' || a.status === 'ON_HOLD');
  const upcomingAllocs = allocs.filter((a) => a.status === 'PLANNED');
  const historicalAllocs = allocs.filter(
    (a) => a.status === 'COMPLETED' || a.status === 'CANCELLED'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <RoleIconBadge membershipType="RESOURCE" size="sm" />
            <h2 className="text-xl font-bold text-slate-900">My Project Allocations</h2>
          </div>
          <p className="text-xs text-slate-500">
            {profile.displayName} • {profile.designation ?? 'Resource'} •{' '}
            {profile.department ?? 'Engineering'}
          </p>
        </div>
        <Link
          href="/resource/my-work"
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-slate-50"
        >
          Back to My Work
        </Link>
      </div>

      <section className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-3xl border border-white/80 bg-white/85 p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500">Current Workload</span>
          <span
            className={`mt-1 block text-2xl font-bold ${
              profile.availability.isOverAllocated ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {profile.availability.totalAllocatedPercent}%
          </span>
        </div>
        <div className="rounded-3xl border border-white/80 bg-white/85 p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500">Remaining Capacity</span>
          <span className="mt-1 block text-2xl font-bold text-emerald-700">
            {profile.availability.remainingCapacityPercent}%
          </span>
        </div>
        <div className="rounded-3xl border border-white/80 bg-white/85 p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500">Active Projects</span>
          <span className="mt-1 block text-2xl font-bold text-slate-900">
            {profile.availability.activeProjectsCount}
          </span>
        </div>
        <div className="rounded-3xl border border-white/80 bg-white/85 p-4 shadow-sm">
          <span className="text-xs font-semibold text-slate-500">My Teams</span>
          <span className="mt-1 block text-2xl font-bold text-slate-900">
            {profile.teams.length}
          </span>
        </div>
      </section>

      <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <h3 className="text-base font-bold text-slate-900">
          Current & Upcoming Allocations ({currentAllocs.length + upcomingAllocs.length})
        </h3>
        {currentAllocs.length + upcomingAllocs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No active or upcoming project allocations.</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {[...currentAllocs, ...upcomingAllocs].map((a) => (
              <div
                key={a.documentId}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-blue-700">
                      {a.project?.projectKey}
                    </span>
                    <h4 className="text-sm font-bold text-slate-900">{a.project?.name}</h4>
                  </div>
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-bold text-blue-800">
                    {a.allocationPercent}%
                  </span>
                </div>
                <p className="mt-2 text-slate-700">
                  <span className="font-semibold">Responsibility:</span> {a.responsibility}
                </p>
                <p className="mt-1 text-slate-600">
                  <span className="font-semibold">Allocation Status:</span> {a.status} •{' '}
                  <span className="font-semibold">Project Status:</span> {a.project?.status}
                </p>
                <p className="mt-1 text-slate-500">
                  {a.plannedStartDate} → {a.plannedEndDate}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <h3 className="text-base font-bold text-slate-900">
          Previous Assignments ({historicalAllocs.length})
        </h3>
        {historicalAllocs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No completed or cancelled assignments.</p>
        ) : (
          <div className="mt-3 space-y-2 text-xs">
            {historicalAllocs.map((a) => (
              <div
                key={a.documentId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5"
              >
                <div>
                  <span className="font-semibold text-slate-900">
                    {a.project?.projectKey} — {a.project?.name}
                  </span>{' '}
                  <span className="text-slate-600">({a.responsibility})</span>
                </div>
                <div className="text-slate-500">
                  {a.allocationPercent}% • {a.status} • {a.plannedStartDate} → {a.plannedEndDate}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
