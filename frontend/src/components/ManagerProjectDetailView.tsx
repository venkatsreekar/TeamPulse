'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatTimestamp } from '@/lib/format';
import type {
  CompanyMembershipSummary,
  ProjectPriority,
  ProjectScheduleHealth,
  ProjectStatus,
  ProjectTrackingActiveResource,
  ProjectTrackingData,
  TeamSummary,
} from '@/types/teampulse';
import { RoleIconBadge } from './Badges';
import { TaskScheduleBadge } from './TaskScheduleBadge';

const HEALTH_META: Record<ProjectScheduleHealth, { label: string; badge: string }> = {
  NOT_STARTED: { label: 'Not started', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  ON_SCHEDULE: { label: 'On schedule', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  DUE_SOON: { label: 'Due soon', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  OVERDUE: { label: 'Overdue', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
  COMPLETED: { label: 'Completed', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  ON_HOLD: { label: 'On hold', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  ARCHIVED: { label: 'Archived', badge: 'bg-slate-100 text-slate-600 border-slate-200' },
};

const STATUS_BADGE: Record<string, string> = {
  PLANNING: 'bg-sky-50 text-sky-700 border-sky-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ON_HOLD: 'bg-amber-50 text-amber-800 border-amber-200',
  COMPLETED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  ARCHIVED: 'bg-slate-100 text-slate-600 border-slate-200',
};

const PRIORITY_BADGE: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-700',
  MEDIUM: 'bg-blue-50 text-blue-700',
  HIGH: 'bg-amber-100 text-amber-800',
  CRITICAL: 'bg-rose-100 text-rose-700',
};

type OverviewSortKey = 'resource' | 'responsibility' | 'taskStatus' | 'updateStatus';

export default function ManagerProjectDetailView({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [tracking, setTracking] = useState<ProjectTrackingData | null>(null);
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [managers, setManagers] = useState<CompanyMembershipSummary[]>([]);
  const [currentRole, setCurrentRole] = useState<string | null>(null);
  const [currentMembershipDocId, setCurrentMembershipDocId] = useState<string | null>(null);

  // Project edit form state
  const [showEditForm, setShowEditForm] = useState(false);
  const [name, setName] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('PLANNING');
  const [priority, setPriority] = useState<ProjectPriority>('MEDIUM');
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [targetEndDate, setTargetEndDate] = useState('');
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [managerIds, setManagerIds] = useState<string[]>([]);

  // Resource work overview filters & sorting
  const [resourceFilter, setResourceFilter] = useState('');
  const [responsibilityFilter, setResponsibilityFilter] = useState('');
  const [allocationStatusFilter, setAllocationStatusFilter] = useState('');
  const [taskStatusFilter, setTaskStatusFilter] = useState('');
  const [updateStatusFilter, setUpdateStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<OverviewSortKey>('resource');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const [trackRes, teamRes, memRes, meRes] = await Promise.all([
          fetch(`/api/projects/${encodeURIComponent(documentId)}/tracking`, { cache: 'no-store' }),
          fetch('/api/teams?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
          fetch('/api/company/members?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
          fetch('/api/auth/me', { cache: 'no-store' }),
        ]);

        if (trackRes.status === 401 || teamRes.status === 401 || memRes.status === 401) {
          router.replace('/manager/login');
          router.refresh();
          return;
        }

        const trackJson = await trackRes.json().catch(() => ({}));
        const teamJson = await teamRes.json().catch(() => ({}));
        const memJson = await memRes.json().catch(() => ({}));
        const meJson = await meRes.json().catch(() => ({}));
        const meMembership = meJson.membership ?? meJson.user?.membership;
        if (meRes.ok && meMembership) {
          setCurrentRole(meMembership.membershipType ?? null);
          setCurrentMembershipDocId(meMembership.documentId ?? null);
        }

        if (!trackRes.ok || !trackJson.data) {
          setError(trackJson.error || 'Project not found');
          return;
        }

        const data = trackJson.data as ProjectTrackingData;
        setTracking(data);
        const p = data.project;
        setName(p.name);
        setProjectKey(p.projectKey);
        setDescription(p.description ?? '');
        setStatus(p.status);
        setPriority(p.priority);
        setPlannedStartDate(p.plannedStartDate ?? '');
        setTargetEndDate(p.targetEndDate ?? '');
        setTeamIds(p.teams.map((t) => t.documentId).filter(Boolean));
        setManagerIds(p.managers.map((m) => m.documentId!).filter(Boolean));

        if (teamRes.ok) {
          setTeams(Array.isArray(teamJson.data) ? teamJson.data : []);
        }
        if (memRes.ok) {
          const all = Array.isArray(memJson.data) ? (memJson.data as CompanyMembershipSummary[]) : [];
          setManagers(
            all.filter(
              (m) =>
                (m.membershipType === 'PRIMARY_OWNER' || m.membershipType === 'MANAGER') &&
                m.documentId
            )
          );
        }
      } catch {
        setError('Unable to load project tracking details');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [documentId, router]
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadData(false));
  }, [loadData]);

  // Re-fetch fresh tracking data when returning to this tab/window
  useEffect(() => {
    const onFocus = () => {
      void loadData(true);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadData(true);
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadData]);

  function toggleId(list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, id: string) {
    setList((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(documentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          projectKey: projectKey.trim().toUpperCase(),
          description: description.trim() || null,
          status,
          priority,
          plannedStartDate: plannedStartDate || null,
          targetEndDate: targetEndDate || null,
          teamDocumentIds: teamIds,
          managerDocumentIds: managerIds,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update project');
        return;
      }
      setFeedback('Project updated.');
      setShowEditForm(false);
      await loadData(true);
    } finally {
      setSaving(false);
    }
  }

  const allOverviewRows = useMemo(() => {
    if (!tracking) return [];
    const active = tracking.activeResources.map((item) => ({
      kind: 'ACTIVE' as const,
      ...item,
    }));
    const planned = tracking.plannedAllocations.map((item) => ({
      kind: 'PLANNED' as const,
      resource: item.resource,
      allocation: item.allocation,
      currentFocus: null,
      otherAssignedTasks: [],
      todayDailyUpdate: null,
    }));
    const onHold = tracking.onHoldAllocations.map((item) => ({
      kind: 'ON_HOLD' as const,
      resource: item.resource,
      allocation: item.allocation,
      currentFocus: null,
      otherAssignedTasks: [],
      todayDailyUpdate: null,
    }));
    return [...active, ...planned, ...onHold];
  }, [tracking]);

  const filteredOverviewRows = useMemo(() => {
    const qRes = resourceFilter.trim().toLowerCase();
    const qResp = responsibilityFilter.trim().toLowerCase();

    const filtered = allOverviewRows.filter((row) => {
      const resName = (row.resource?.displayName || row.resource?.user?.email || '').toLowerCase();
      if (qRes && !resName.includes(qRes)) return false;
      if (qResp && !row.allocation.responsibility.toLowerCase().includes(qResp)) return false;
      if (allocationStatusFilter && row.allocation.status !== allocationStatusFilter) return false;

      if (taskStatusFilter) {
        if (taskStatusFilter === 'NO_FOCUS') {
          if (row.currentFocus !== null) return false;
        } else if (row.currentFocus?.status !== taskStatusFilter) {
          return false;
        }
      }

      if (updateStatusFilter) {
        if (updateStatusFilter === 'NONE') {
          if (row.todayDailyUpdate !== null) return false;
        } else if (row.todayDailyUpdate?.status !== updateStatusFilter) {
          return false;
        }
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'resource') {
        cmp = (a.resource?.displayName ?? '').localeCompare(b.resource?.displayName ?? '');
      } else if (sortBy === 'responsibility') {
        cmp = a.allocation.responsibility.localeCompare(b.allocation.responsibility);
      } else if (sortBy === 'taskStatus') {
        cmp = (a.currentFocus?.status ?? 'ZZZ').localeCompare(b.currentFocus?.status ?? 'ZZZ');
      } else if (sortBy === 'updateStatus') {
        cmp = (a.todayDailyUpdate?.status ?? 'ZZZ').localeCompare(
          b.todayDailyUpdate?.status ?? 'ZZZ'
        );
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [
    allOverviewRows,
    allocationStatusFilter,
    resourceFilter,
    responsibilityFilter,
    sortBy,
    sortDir,
    taskStatusFilter,
    updateStatusFilter,
  ]);

  if (loading) {
    return (
      <div className="space-y-4" aria-label="Loading project tracking">
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!tracking) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || 'Project not found'}
        </div>
        <Link href="/manager/projects" className="text-xs font-semibold text-blue-600 hover:underline">
          &larr; Back to Projects
        </Link>
      </div>
    );
  }

  const {
    asOfDate,
    project,
    scheduleHealth,
    taskSummary,
    tasks,
    activeResources,
    plannedAllocations,
    onHoldAllocations,
    dependencySummary,
    dependencies,
    issueSummary,
    taskIssues,
  } = tracking;
  const healthMeta = HEALTH_META[scheduleHealth] ?? HEALTH_META.ON_SCHEDULE;
  const canManageProject =
    currentRole === 'PRIMARY_OWNER' ||
    Boolean(
      currentMembershipDocId &&
        project.managers.some((m) => m.documentId === currentMembershipDocId)
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/manager/projects" className="text-xs font-semibold text-blue-600 hover:underline">
          &larr; Back to Projects
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData(true)}
            disabled={refreshing}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-slate-50 disabled:opacity-60"
          >
            {refreshing ? 'Refreshing...' : 'Refresh Tracking'}
          </button>
          {canManageProject ? (
            <button
              type="button"
              onClick={() => setShowEditForm((v) => !v)}
              className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              {showEditForm ? 'Close Settings' : 'Edit Project Settings'}
            </button>
          ) : (
            <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              View only (not assigned as Manager)
            </span>
          )}
        </div>
      </div>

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

      {/* 1. Project Header and Status */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                {project.projectKey}
              </span>
              <h1 className="text-2xl font-bold text-slate-900">{project.name}</h1>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  STATUS_BADGE[project.status] ?? STATUS_BADGE.PLANNING
                }`}
              >
                {project.status}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  PRIORITY_BADGE[project.priority] ?? PRIORITY_BADGE.MEDIUM
                }`}
              >
                {project.priority} Priority
              </span>
            </div>
            {project.description ? (
              <p className="max-w-3xl text-sm text-slate-600">{project.description}</p>
            ) : (
              <p className="text-xs italic text-slate-400">No project description provided.</p>
            )}
            <p className="text-xs text-slate-500">
              Tracking date: <span className="font-semibold text-slate-700">{asOfDate}</span> (Asia/Kolkata)
              {project.teams.length > 0 && (
                <> • Teams: {project.teams.map((t) => t.name).join(', ')}</>
              )}
              {project.managers.length > 0 && (
                <> • Managers: {project.managers.map((m) => m.displayName).join(', ')}</>
              )}
            </p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${healthMeta.badge}`}>
            Schedule: {healthMeta.label}
          </span>
        </div>
      </section>

      {/* Collapsible Edit Project Settings */}
      {showEditForm && (
        <form
          onSubmit={handleSaveProject}
          className="space-y-5 rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-bold text-slate-900">Edit Project Settings</h2>

          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="Project name"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="text"
              value={projectKey}
              onChange={(e) => setProjectKey(e.target.value.toUpperCase())}
              required
              placeholder="KEY"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm uppercase"
            />
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Description"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="PLANNING">PLANNING</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="ON_HOLD">ON_HOLD</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Priority</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ProjectPriority)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Start Date</span>
              <input
                type="date"
                value={plannedStartDate}
                onChange={(e) => setPlannedStartDate(e.target.value)}
                aria-label="Planned Start Date"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">End Date</span>
              <input
                type="date"
                value={targetEndDate}
                onChange={(e) => setTargetEndDate(e.target.value)}
                aria-label="Target End Date"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                Associated Teams ({teamIds.length})
              </h3>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-sm">
                {teams.map((t) => (
                  <label key={t.documentId} className="flex items-center gap-2 py-0.5">
                    <input
                      type="checkbox"
                      checked={teamIds.includes(t.documentId)}
                      onChange={() => toggleId(teamIds, setTeamIds, t.documentId)}
                    />
                    <span>{t.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                Assigned Managers ({managerIds.length})
              </h3>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-sm">
                {managers.map((m) => (
                  <label key={m.documentId!} className="flex items-center gap-2 py-0.5">
                    <input
                      type="checkbox"
                      checked={managerIds.includes(m.documentId!)}
                      onChange={() => toggleId(managerIds, setManagerIds, m.documentId!)}
                    />
                    <RoleIconBadge membershipType={m.membershipType} size="xs" />
                    <span>
                      {m.displayName} ({m.membershipType})
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Project Changes'}
          </button>
        </form>
      )}

      {/* 2. Project Tracking Progress and Dates */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Project Task Completion</h2>
              <p className="text-xs text-slate-500">
                Completed vs eligible (non-cancelled) tasks
              </p>
            </div>
            <span className="text-lg font-bold text-indigo-700">
              {taskSummary.eligibleTasksCount === 0
                ? 'No tasks yet'
                : `${taskSummary.completedTasksCount} / ${taskSummary.eligibleTasksCount} tasks completed`}
            </span>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
              <div className="text-lg font-bold text-emerald-700">
                {taskSummary.completedOnTimeCount}
              </div>
              <div className="text-[11px] text-emerald-800">Completed on time</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-2.5">
              <div className="text-lg font-bold text-amber-700">
                {taskSummary.completedLateCount}
              </div>
              <div className="text-[11px] text-amber-800">Completed late</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <div className="text-lg font-bold text-slate-700">
                {taskSummary.completedDateUnavailableCount}
              </div>
              <div className="text-[11px] text-slate-600">Completed — date unavailable</div>
            </div>
          </div>
          {taskSummary.completedTasksCount >
            taskSummary.completedOnTimeCount +
              taskSummary.completedLateCount +
              taskSummary.completedDateUnavailableCount && (
            <p className="mt-2 text-[11px] text-slate-500">
              {taskSummary.completedTasksCount -
                (taskSummary.completedOnTimeCount +
                  taskSummary.completedLateCount +
                  taskSummary.completedDateUnavailableCount)}{' '}
              completed task(s) had no deadline set.
            </p>
          )}
          {taskSummary.cancelledTasksCount > 0 && (
            <p className="mt-2 text-[11px] text-slate-500">
              {taskSummary.cancelledTasksCount} cancelled task(s) excluded.
            </p>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Project Timeline &amp; Dates</h2>
            <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${healthMeta.badge}`}>
              {healthMeta.label}
            </span>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <dt className="font-medium text-slate-500">Planned Start</dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {project.plannedStartDate || 'Not set'}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <dt className="font-medium text-slate-500">Target End</dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {project.targetEndDate || 'Not set'}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <dt className="font-medium text-slate-500">Actual Start</dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {project.actualStartDate || 'Not recorded'}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
              <dt className="font-medium text-slate-500">Actual Completion</dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {project.actualEndDate || 'Not recorded'}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* 3. Task Summary */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Total Tasks</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{taskSummary.totalTasks}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Completed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{taskSummary.completedTasksCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">In Progress</p>
          <p className="mt-1 text-2xl font-bold text-indigo-600">
            {taskSummary.inProgressTasksCount}
          </p>
          <p className="text-[11px] text-slate-500">{taskSummary.inReviewTasksCount} in review</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Pending (TODO) / Blocked</p>
          <p className="mt-1 text-2xl font-bold text-slate-700">
            {taskSummary.pendingTasksCount}{' '}
            <span className="text-base font-semibold text-rose-600">
              / {taskSummary.blockedTasksCount}
            </span>
          </p>
          <p className="text-[11px] text-slate-500">{taskSummary.dueSoonTasksCount} due soon</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Overdue Tasks</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{taskSummary.overdueTasksCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Open Dependencies</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {dependencySummary.unresolvedCount}
          </p>
          <p className="text-[11px] text-slate-500">
            {dependencySummary.criticalCount} critical • {dependencySummary.delayedCount} delayed
          </p>
        </div>
      </section>

      {/* 4. Resources Working on This Project */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Resources Working on This Project ({activeResources.length})
            </h2>
            <p className="text-xs text-slate-500">
              Active CompanyMembership + ACTIVE ProjectAllocation covering {asOfDate} (Asia/Kolkata).
            </p>
          </div>
          <Link
            href="/manager/allocations"
            className="text-xs font-semibold text-indigo-600 hover:underline"
          >
            Manage Allocations &rarr;
          </Link>
        </div>

        {activeResources.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
            No active Resources working on this project today.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {activeResources.map((item: ProjectTrackingActiveResource) => (
              <div
                key={item.allocation.documentId}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs transition duration-150 hover:border-indigo-300 hover:bg-white hover:shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <RoleIconBadge membershipType="RESOURCE" size="xs" />
                      <Link
                        href={
                          item.resource?.documentId
                            ? `/manager/resources/${item.resource.documentId}`
                            : '/manager/resources'
                        }
                        className="text-sm font-bold text-slate-900 hover:text-indigo-600"
                      >
                        {item.resource?.displayName || item.resource?.user?.email || 'Resource'}
                      </Link>
                    </div>
                    <p className="mt-0.5 text-slate-500">
                      {item.resource?.designation || 'Resource'} •{' '}
                      {item.resource?.department || 'Engineering'}
                      {item.resource?.user?.email ? ` • ${item.resource.user.email}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                      {item.allocation.status}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 text-slate-600">
                  <span>
                    <strong className="text-slate-800">Responsibility:</strong>{' '}
                    {item.allocation.responsibility}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {item.allocation.plannedStartDate} &rarr; {item.allocation.plannedEndDate}
                  </span>
                </div>

                {/* Current Focus */}
                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Current Task
                  </p>
                  {item.currentFocus ? (
                    <div className="mt-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          href={`/manager/tasks/${item.currentFocus.taskDocumentId}`}
                          className="font-semibold text-indigo-700 hover:underline"
                        >
                          {item.currentFocus.title}
                        </Link>
                        <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700">
                          {item.currentFocus.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-500">
                        Due: {item.currentFocus.plannedDueDate || '—'} • Updated:{' '}
                        {formatTimestamp(item.currentFocus.updatedAt)}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 italic text-slate-500">No current task selected</p>
                  )}
                </div>

                {/* Today's Project Daily Update */}
                <div className="mt-2.5 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Today&apos;s Daily Update ({asOfDate})
                    </p>
                    {item.todayDailyUpdate && (
                      <Link
                        href={`/manager/daily-updates/${item.todayDailyUpdate.documentId}`}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          item.todayDailyUpdate.status === 'SUBMITTED'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {item.todayDailyUpdate.status}
                      </Link>
                    )}
                  </div>

                  {item.todayDailyUpdate ? (
                    <div className="mt-1.5 space-y-1.5">
                      <div>
                        <span className="font-semibold text-slate-800">Today&apos;s Plan:</span>{' '}
                        <span className="text-slate-700">{item.todayDailyUpdate.plannedWork}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-800">Completed Today:</span>{' '}
                        <span className="text-slate-700">{item.todayDailyUpdate.completedWork}</span>
                      </div>
                      {item.todayDailyUpdate.relatedAssignments.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          <span className="text-[11px] font-semibold text-slate-600">Tasks:</span>
                          {item.todayDailyUpdate.relatedAssignments.map((ra) => (
                            <span
                              key={ra.documentId}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700"
                            >
                              {ra.taskTitle}
                            </span>
                          ))}
                        </div>
                      )}
                      {item.todayDailyUpdate.relatedDependencies.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          <span className="text-[11px] font-semibold text-slate-600">
                            Dependencies:
                          </span>
                          {item.todayDailyUpdate.relatedDependencies.map((rd) => (
                            <span
                              key={rd.documentId}
                              className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800"
                            >
                              {rd.dependentTaskTitle || rd.externalTitle || 'Dependency'} ({rd.status})
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="text-[11px] text-slate-400">
                        Updated: {formatTimestamp(item.todayDailyUpdate.updatedAt)}
                        {item.todayDailyUpdate.submittedAt
                          ? ` • Submitted: ${formatTimestamp(item.todayDailyUpdate.submittedAt)}`
                          : ''}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 italic text-slate-500">No daily update submitted yet.</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Upcoming (PLANNED) and Paused (ON_HOLD) Allocations */}
        {(plannedAllocations.length > 0 || onHoldAllocations.length > 0) && (
          <div className="grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
            {plannedAllocations.length > 0 && (
              <div className="rounded-xl border border-sky-200/80 bg-sky-50/40 p-4 text-xs">
                <h3 className="font-bold text-slate-900">
                  Upcoming Assignments — Planned ({plannedAllocations.length})
                </h3>
                <div className="mt-2 space-y-1.5">
                  {plannedAllocations.map((p) => (
                    <div
                      key={p.allocation.documentId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2"
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <RoleIconBadge membershipType="RESOURCE" size="xs" />
                        {p.resource?.displayName} ({p.allocation.responsibility})
                      </span>
                      <span className="text-slate-500">
                        {p.allocation.plannedStartDate} &rarr;{' '}
                        {p.allocation.plannedEndDate}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {onHoldAllocations.length > 0 && (
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-4 text-xs">
                <h3 className="font-bold text-slate-900">
                  Paused Assignments — On Hold ({onHoldAllocations.length})
                </h3>
                <div className="mt-2 space-y-1.5">
                  {onHoldAllocations.map((p) => (
                    <div
                      key={p.allocation.documentId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2"
                    >
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <RoleIconBadge membershipType="RESOURCE" size="xs" />
                        {p.resource?.displayName} ({p.allocation.responsibility})
                      </span>
                      <span className="text-slate-500">
                        {p.allocation.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 5. Resource Work Overview Table (Filterable & Sortable) */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">Resource Work Overview</h2>
            <p className="text-xs text-slate-500">
              Filter and sort allocated Resources, Current Focus, and Today&apos;s Daily Updates.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as OverviewSortKey)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
              aria-label="Sort Resource Work Overview"
            >
              <option value="resource">Sort: Resource</option>
              <option value="responsibility">Sort: Responsibility</option>
              <option value="taskStatus">Sort: Task Status</option>
              <option value="updateStatus">Sort: Update Status</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
            >
              {sortDir === 'asc' ? 'Asc' : 'Desc'}
            </button>
          </div>
        </div>

        <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="text"
            value={resourceFilter}
            onChange={(e) => setResourceFilter(e.target.value)}
            placeholder="Filter by Resource..."
            className="rounded-lg border border-slate-200 px-2.5 py-1.5"
          />
          <input
            type="text"
            value={responsibilityFilter}
            onChange={(e) => setResponsibilityFilter(e.target.value)}
            placeholder="Filter by Responsibility..."
            className="rounded-lg border border-slate-200 px-2.5 py-1.5"
          />
          <select
            value={allocationStatusFilter}
            onChange={(e) => setAllocationStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
          >
            <option value="">All Allocation Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="PLANNED">PLANNED</option>
            <option value="ON_HOLD">ON_HOLD</option>
          </select>
          <select
            value={taskStatusFilter}
            onChange={(e) => setTaskStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
          >
            <option value="">All Task Statuses</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="NO_FOCUS">No current task selected</option>
          </select>
          <select
            value={updateStatusFilter}
            onChange={(e) => setUpdateStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
          >
            <option value="">All Update Statuses</option>
            <option value="SUBMITTED">SUBMITTED</option>
            <option value="DRAFT">DRAFT</option>
            <option value="NONE">No update yet</option>
          </select>
        </div>

        {filteredOverviewRows.length === 0 ? (
          <p className="text-xs text-slate-500">No Resources match the selected filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2.5 pr-4">Resource</th>
                  <th className="py-2.5 pr-4">Responsibility</th>
                  <th className="py-2.5 pr-4">Allocation</th>
                  <th className="py-2.5 pr-4">Current Task</th>
                  <th className="py-2.5 pr-4">Today&apos;s Plan</th>
                  <th className="py-2.5">Update Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOverviewRows.map((row) => (
                  <tr key={row.allocation.documentId} className="hover:bg-slate-50/80">
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      <span className="inline-flex items-center gap-1.5">
                        <RoleIconBadge membershipType="RESOURCE" size="xs" />
                        <span>{row.resource?.displayName || 'Resource'}</span>
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-700">{row.allocation.responsibility}</td>
                    <td className="py-3 pr-4">
                      <span className="text-[11px] font-medium text-slate-700">
                        {row.allocation.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      {row.currentFocus ? (
                        <Link
                          href={`/manager/tasks/${row.currentFocus.taskDocumentId}`}
                          className="font-medium text-indigo-700 hover:underline"
                        >
                          {row.currentFocus.title} ({row.currentFocus.status})
                        </Link>
                      ) : (
                        <span className="italic text-slate-400">No current task selected</span>
                      )}
                    </td>
                    <td className="max-w-xs py-3 pr-4 text-slate-700">
                      {row.todayDailyUpdate ? (
                        <span className="line-clamp-2">{row.todayDailyUpdate.plannedWork}</span>
                      ) : (
                        <span className="italic text-slate-400">No daily update submitted yet.</span>
                      )}
                    </td>
                    <td className="py-3">
                      {row.todayDailyUpdate ? (
                        <Link
                          href={`/manager/daily-updates/${row.todayDailyUpdate.documentId}`}
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            row.todayDailyUpdate.status === 'SUBMITTED'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {row.todayDailyUpdate.status}
                        </Link>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 6. Project Tasks & Dependencies / Delays Overview */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Project Tasks ({tasks.length})</h2>
            <Link href="/manager/tasks" className="text-xs font-semibold text-blue-600 hover:underline">
              Manage Tasks &rarr;
            </Link>
          </div>
          {tasks.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No tasks yet.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {tasks.slice(0, 10).map((t) => (
                <Link
                  key={t.documentId}
                  href={`/manager/tasks/${t.documentId}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-2 transition hover:border-indigo-300 hover:bg-white"
                >
                  <div>
                    <span className="font-semibold text-slate-800">{t.title}</span>
                    <span className="ml-2 text-[11px] text-slate-500">
                      Due: {t.plannedDueDate || '—'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <TaskScheduleBadge
                      state={t.scheduleState}
                      label={t.scheduleStateLabel}
                    />
                    <span className="text-slate-600">{t.status}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Dependencies &amp; Delays ({dependencies.length})
            </h2>
            <span className="text-xs text-slate-500">
              {dependencySummary.unresolvedCount} unresolved
            </span>
          </div>
          {dependencies.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">No unresolved dependencies.</p>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              {dependencies.slice(0, 12).map((d) => {
                const isSevere = d.status === 'CRITICAL' || d.status === 'DELAYED';
                return (
                  <div
                    key={d.documentId}
                    className={`rounded-xl border px-3 py-2.5 ${
                      isSevere
                        ? 'border-rose-200 bg-rose-50/70'
                        : d.isHoldingUpWork
                          ? 'border-amber-200 bg-amber-50/60'
                          : 'border-slate-100 bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {d.dependentTask?.documentId ? (
                          <Link
                            href={`/manager/tasks/${d.dependentTask.documentId}`}
                            className="font-bold text-slate-900 hover:text-indigo-600 hover:underline"
                          >
                            {d.dependentTask.title}
                          </Link>
                        ) : (
                          <span className="font-bold text-slate-900">Task</span>
                        )}{' '}
                        &larr;{' '}
                        <span className="font-semibold text-blue-700">
                          {d.category === 'EXTERNAL'
                            ? `${d.externalTitle} (External)`
                            : `${d.predecessorTask?.title} (${d.predecessorTask?.status})`}
                        </span>
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          d.status === 'CRITICAL'
                            ? 'bg-rose-100 text-rose-700'
                            : d.status === 'DELAYED'
                              ? 'bg-amber-100 text-amber-800'
                              : d.status === 'COMPLETED'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {d.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {d.category} • {d.relationshipType ?? 'FINISH_TO_START'}
                      {d.expectedDate ? ` • Expected: ${d.expectedDate}` : ''}
                      {d.isHoldingUpWork ? ' • Holding up work' : ''}
                    </p>
                    {d.affectedResources.length > 0 && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        Affected Resources:{' '}
                        {d.affectedResources.map((r) => r.displayName).join(', ')}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
      {/* 7. Task Issues */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Task Issues ({issueSummary.totalIssues})
            </h2>
            <p className="text-xs text-slate-500">
              {issueSummary.unresolvedCount} unresolved • {issueSummary.openCount} open •{' '}
              {issueSummary.criticalCount} critical
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-rose-700">
              Open: {issueSummary.openCount}
            </span>
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800">
              Ack: {issueSummary.acknowledgedCount}
            </span>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-indigo-700">
              In Progress: {issueSummary.inProgressCount}
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
              Resolved: {issueSummary.resolvedCount}
            </span>
          </div>
        </div>
        {taskIssues.length === 0 ? (
          <p className="text-xs text-slate-500">No issues reported for this project.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {taskIssues.map((issue) => (
              <Link
                key={issue.documentId}
                href={issue.task ? `/manager/tasks/${issue.task.documentId}` : '/manager/tasks'}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3 transition hover:border-indigo-300 hover:bg-white"
              >
                <div>
                  <p className="font-semibold text-slate-900">{issue.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {issue.task?.title || 'Task'} • Reported by{' '}
                    {issue.reportedBy?.displayName || 'Resource'}
                    {issue.assignedTo?.displayName
                      ? ` • Assigned to ${issue.assignedTo.displayName}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      issue.severity === 'CRITICAL'
                        ? 'bg-rose-100 text-rose-700'
                        : issue.severity === 'HIGH'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {issue.severity}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
                    {issue.status}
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
