'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  CompanyMembershipSummary,
  ProjectPriority,
  ProjectStatus,
  ProjectSummary,
  TeamSummary,
} from '@/types/teampulse';

const STATUS_BADGE: Record<ProjectStatus, string> = {
  PLANNING: 'bg-slate-100 text-slate-700',
  ACTIVE: 'bg-emerald-100 text-emerald-700',
  ON_HOLD: 'bg-amber-100 text-amber-800',
  COMPLETED: 'bg-blue-100 text-blue-700',
  ARCHIVED: 'bg-slate-200 text-slate-600',
};

const PRIORITY_BADGE: Record<ProjectPriority, string> = {
  LOW: 'bg-slate-100 text-slate-600',
  MEDIUM: 'bg-blue-100 text-blue-700',
  HIGH: 'bg-amber-100 text-amber-800',
  CRITICAL: 'bg-rose-100 text-rose-700',
};

export default function ManagerProjectsView() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [managers, setManagers] = useState<CompanyMembershipSummary[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create form
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('PLANNING');
  const [priority, setPriority] = useState<ProjectPriority>('MEDIUM');
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [targetEndDate, setTargetEndDate] = useState('');
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [selectedManagers, setSelectedManagers] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [currentRole, setCurrentRole] = useState<string | null>(null);
  const [currentMembershipDocId, setCurrentMembershipDocId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ pageSize: '100' });
      if (statusFilter) qs.set('status', statusFilter);
      if (priorityFilter) qs.set('priority', priorityFilter);
      if (search.trim()) qs.set('q', search.trim());

      const [projRes, teamRes, memRes, meRes] = await Promise.all([
        fetch(`/api/projects?${qs.toString()}`, { cache: 'no-store' }),
        fetch('/api/teams?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
        fetch('/api/company/members?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
        fetch('/api/auth/me', { cache: 'no-store' }),
      ]);

      if (projRes.status === 401 || teamRes.status === 401 || memRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }

      const projJson = await projRes.json().catch(() => ({}));
      const teamJson = await teamRes.json().catch(() => ({}));
      const memJson = await memRes.json().catch(() => ({}));
      const meJson = await meRes.json().catch(() => ({}));
      const meMembership = meJson.membership ?? meJson.user?.membership;
      if (meRes.ok && meMembership) {
        setCurrentRole(meMembership.membershipType ?? null);
        setCurrentMembershipDocId(meMembership.documentId ?? null);
      }

      if (!projRes.ok) {
        setError(projJson.error || 'Failed to load projects');
      } else {
        setProjects(Array.isArray(projJson.data) ? projJson.data : []);
      }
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
      setError('Unable to load projects');
    } finally {
      setLoading(false);
    }
  }, [priorityFilter, router, search, statusFilter]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  function toggleId(list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, id: string) {
    setList((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          projectKey: projectKey.trim().toUpperCase(),
          description: description.trim() || null,
          status,
          priority,
          ...(plannedStartDate ? { plannedStartDate } : {}),
          ...(targetEndDate ? { targetEndDate } : {}),
          teamDocumentIds: selectedTeams,
          ...(currentRole === 'PRIMARY_OWNER'
            ? selectedManagers.length > 0
              ? { managerDocumentIds: selectedManagers }
              : {}
            : currentMembershipDocId
              ? { managerDocumentIds: [currentMembershipDocId] }
              : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to create project');
        return;
      }

      setName('');
      setProjectKey('');
      setDescription('');
      setStatus('PLANNING');
      setPriority('MEDIUM');
      setPlannedStartDate('');
      setTargetEndDate('');
      setSelectedTeams([]);
      setSelectedManagers([]);
      setCreateOpen(false);
      setFeedback(`Project "${json.data?.projectKey}" created.`);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchive(docId: string, key: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/projects/${encodeURIComponent(docId)}/archive`, {
      method: 'POST',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to archive project');
      return;
    }
    setFeedback(`Archived project "${key}".`);
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Company Projects</h2>
          <p className="text-xs text-slate-500">
            Manage cross-team projects, priorities, timelines, and overseeing Managers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen((prev) => !prev)}
          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          {createOpen ? 'Close Form' : '+ Create Project'}
        </button>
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

      {createOpen && (
        <form
          onSubmit={handleCreateProject}
          className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md"
        >
          <h3 className="text-base font-bold text-slate-900">New Project</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter project name"
              required
              minLength={2}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="text"
              value={projectKey}
              onChange={(e) => setProjectKey(e.target.value.toUpperCase())}
              placeholder="Enter project key"
              required
              minLength={2}
              maxLength={20}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm uppercase"
            />
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Enter project description (optional)"
            rows={2}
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">Associate Teams</p>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs">
                {(() => {
                  const selectableTeams =
                    currentRole === 'PRIMARY_OWNER'
                      ? teams
                      : teams.filter((t) =>
                          t.managers.some((m) => m.documentId === currentMembershipDocId)
                        );
                  return selectableTeams.length === 0 ? (
                    <p className="text-slate-400">
                      {currentRole === 'PRIMARY_OWNER'
                        ? 'No active teams available.'
                        : 'No active teams assigned to you.'}
                    </p>
                  ) : (
                    selectableTeams.map((t) => (
                      <label key={t.documentId} className="flex items-center gap-2 py-0.5">
                        <input
                          type="checkbox"
                          checked={selectedTeams.includes(t.documentId)}
                          onChange={() => toggleId(selectedTeams, setSelectedTeams, t.documentId)}
                        />
                        <span>{t.name}</span>
                      </label>
                    ))
                  );
                })()}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">Assign Managers</p>
              {currentRole === 'PRIMARY_OWNER' ? (
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs">
                  {managers.map((m) => (
                    <label key={m.documentId!} className="flex items-center gap-2 py-0.5">
                      <input
                        type="checkbox"
                        checked={selectedManagers.includes(m.documentId!)}
                        onChange={() => toggleId(selectedManagers, setSelectedManagers, m.documentId!)}
                      />
                      <span>
                        {m.displayName} ({m.membershipType})
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <div className="flex min-h-[44px] items-center rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-700">
                  {(() => {
                    const selfManager = managers.find((m) => m.documentId === currentMembershipDocId);
                    return (
                      <span>
                        <span className="font-semibold text-slate-900">
                          {selfManager?.displayName ?? 'You'}
                        </span>{' '}
                        (assigned automatically)
                      </span>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? 'Creating...' : 'Create Project'}
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or key..."
          className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-sm"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="PLANNING">PLANNING</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="ON_HOLD">ON_HOLD</option>
          <option value="COMPLETED">COMPLETED</option>
          <option value="ARCHIVED">ARCHIVED</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-sm"
        >
          <option value="">All Priorities</option>
          <option value="LOW">LOW</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="HIGH">HIGH</option>
          <option value="CRITICAL">CRITICAL</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-3xl border border-white/80 bg-white/80 p-6 text-sm text-slate-500">
          Loading projects...
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-3xl border border-white/80 bg-white/80 p-8 text-center text-sm text-slate-500">
          No projects found. Create your first company project above.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => {
            const canManage =
              currentRole === 'PRIMARY_OWNER' ||
              Boolean(
                currentMembershipDocId &&
                  p.managers.some((m) => m.documentId === currentMembershipDocId)
              );
            return (
            <div
              key={p.documentId}
              className="flex flex-col justify-between rounded-3xl border border-white/80 bg-white/85 p-5 shadow-sm backdrop-blur-md"
            >
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-bold text-blue-700">{p.projectKey}</span>
                    <Link
                      href={`/manager/projects/${p.documentId}`}
                      className="block text-base font-bold text-slate-900 hover:text-blue-700"
                    >
                      {p.name}
                    </Link>
                  </div>
                  <div className="flex gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        PRIORITY_BADGE[p.priority] ?? PRIORITY_BADGE.MEDIUM
                      }`}
                    >
                      {p.priority}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGE[p.status] ?? STATUS_BADGE.PLANNING
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                </div>
                {p.description && <p className="mt-1.5 text-xs text-slate-600">{p.description}</p>}
                <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                  <span>Teams: {p.teams.length}</span>
                  <span>Managers: {p.managers.length}</span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <Link
                  href={`/manager/projects/${p.documentId}`}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  {canManage ? 'Manage Project →' : 'View Project →'}
                </Link>
                {!canManage ? (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                    View only
                  </span>
                ) : (
                  p.status !== 'ARCHIVED' && (
                    <button
                      type="button"
                      onClick={() => handleArchive(p.documentId, p.projectKey)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Archive
                    </button>
                  )
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
