'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RoleIconBadge } from './Badges';
import type { ResourceWithAvailability, TeamSummary } from '@/types/teampulse';

export default function ManagerResourcesView() {
  const router = useRouter();
  const [resources, setResources] = useState<ResourceWithAvailability[]>([]);
  const [myTeams, setMyTeams] = useState<TeamSummary[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [addingDocId, setAddingDocId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [teamScopeFilter, setTeamScopeFilter] = useState<'ALL' | 'MINE' | 'OTHER'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadResources = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ pageSize: '100' });
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());

      const [res, teamsRes] = await Promise.all([
        fetch(`/api/resources?${qs.toString()}`, { cache: 'no-store' }),
        fetch('/api/teams?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
      ]);
      if (res.status === 401 || teamsRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }
      const [json, teamsJson] = await Promise.all([
        res.json().catch(() => ({})),
        teamsRes.json().catch(() => ({})),
      ]);
      if (!res.ok) {
        setError(json.error || 'Failed to load company resources');
      } else {
        setResources(Array.isArray(json.data) ? json.data : []);
      }
      if (teamsRes.ok && Array.isArray(teamsJson.data)) {
        const activeTeams = teamsJson.data as TeamSummary[];
        setMyTeams(activeTeams);
        setSelectedTeamId((prev) =>
          prev && activeTeams.some((t) => t.documentId === prev)
            ? prev
            : activeTeams[0]?.documentId ?? ''
        );
      }
    } catch {
      setError('Unable to load company resources');
    } finally {
      setLoading(false);
    }
  }, [router, search, statusFilter]);

  async function handleAddToMyTeam(resource: ResourceWithAvailability) {
    const resourceDocId = resource.documentId;
    const team = myTeams.find((t) => t.documentId === (selectedTeamId || myTeams[0]?.documentId));
    if (!resourceDocId || !team || addingDocId) return;

    setAddingDocId(resourceDocId);
    setError(null);
    setFeedback(null);
    try {
      const currentIds = team.members.map((m) => m.documentId).filter(Boolean) as string[];
      const nextIds = Array.from(new Set([...currentIds, resourceDocId]));
      const res = await fetch(`/api/teams/${encodeURIComponent(team.documentId)}/members`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberDocumentIds: nextIds }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Unable to add resource to team');
        return;
      }
      setFeedback(`Added ${resource.displayName} to ${team.name}.`);
      await loadResources();
    } catch {
      setError('Unable to add resource to team');
    } finally {
      setAddingDocId(null);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadResources());
  }, [loadResources]);

  const hasOtherTeamResources = resources.some((r) => r.isInMyTeam === false);
  const myTeamCount = resources.filter((r) => r.isInMyTeam !== false).length;
  const otherTeamCount = resources.filter((r) => r.isInMyTeam === false).length;

  const displayedResources = [...resources]
    .filter((r) => {
      if (teamScopeFilter === 'MINE') return r.isInMyTeam !== false;
      if (teamScopeFilter === 'OTHER') return r.isInMyTeam === false;
      return true;
    })
    .sort((a, b) => Number(Boolean(b.isInMyTeam)) - Number(Boolean(a.isInMyTeam)));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Resource Directory</h2>
          <p className="text-xs text-slate-500">
            Browse company resources and quickly spot members in your team.
          </p>
        </div>
        <Link
          href="/manager/allocations"
          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Manage Allocations →
        </Link>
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

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, designation..."
          className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-sm"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="INACTIVE">INACTIVE</option>
        </select>
        {hasOtherTeamResources && (
          <div className="flex items-center gap-1.5 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTeamScopeFilter('ALL')}
              className={`rounded-lg px-3 py-1.5 transition ${
                teamScopeFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All ({resources.length})
            </button>
            <button
              type="button"
              onClick={() => setTeamScopeFilter('MINE')}
              className={`rounded-lg px-3 py-1.5 transition ${
                teamScopeFilter === 'MINE'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-indigo-700'
              }`}
            >
              My Team ({myTeamCount})
            </button>
            <button
              type="button"
              onClick={() => setTeamScopeFilter('OTHER')}
              className={`rounded-lg px-3 py-1.5 transition ${
                teamScopeFilter === 'OTHER'
                  ? 'bg-slate-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Other Teams ({otherTeamCount})
            </button>
          </div>
        )}
        {myTeams.length > 1 && hasOtherTeamResources && (
          <select
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            aria-label="Target team to add resources"
            className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-xs font-semibold text-slate-700"
          >
            {myTeams.map((t) => (
              <option key={t.documentId} value={t.documentId}>
                Add to: {t.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <div className="rounded-3xl bg-white/80 p-6 text-sm text-slate-500">Loading resources...</div>
      ) : displayedResources.length === 0 ? (
        <div className="rounded-3xl bg-white/80 p-8 text-center text-sm text-slate-500">
          No Resources found matching your filters.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {displayedResources.map((r) => {
            const isUnassigned = r.teams.length === 0;
            const isMine = hasOtherTeamResources && r.isInMyTeam !== false;
            const isOther = hasOtherTeamResources && r.isInMyTeam === false;
            const canQuickAdd = isOther && isUnassigned && r.status === 'ACTIVE' && myTeams.length > 0;
            return (
            <div
              key={r.documentId ?? r.user?.email}
              className={`flex flex-col justify-between rounded-3xl border p-5 shadow-sm backdrop-blur-md transition duration-150 hover:-translate-y-0.5 hover:shadow-md ${
                isMine
                  ? 'border-indigo-200 bg-indigo-50/25 hover:border-indigo-400'
                  : 'border-slate-200/80 bg-white/90 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/manager/resources/${r.documentId}`}
                        className="inline-flex items-center gap-2 text-base font-bold text-slate-900 hover:text-blue-700"
                      >
                        <RoleIconBadge membershipType="RESOURCE" size="sm" />
                        <span>{r.displayName}</span>
                      </Link>
                      {isMine && (
                        <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                          My Team
                        </span>
                      )}
                      {isOther && !isUnassigned && (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500 ring-1 ring-slate-200">
                          Other Team
                        </span>
                      )}
                      {isOther && isUnassigned && (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-200">
                          Available
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">{r.user?.email}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      r.status === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {r.status}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50/90 p-3 text-center text-xs">
                  <div>
                    <span className="block text-slate-500">Active Proj</span>
                    <span className="font-bold text-slate-900">
                      {r.availability.activeProjectsCount}
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-500">Upcoming</span>
                    <span className="font-bold text-indigo-700">
                      {r.availability.upcomingAllocationsCount}
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-500">Completed</span>
                    <span className="font-bold text-emerald-700">
                      {r.availability.completedAssignmentsCount}
                    </span>
                  </div>
                </div>

                <div className="mt-3 text-xs text-slate-600">
                  <span className="font-semibold">Teams:</span>{' '}
                  {r.teams.length > 0 ? r.teams.map((t) => t.name).join(', ') : 'None'}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {canQuickAdd ? (
                  <button
                    type="button"
                    disabled={addingDocId === r.documentId}
                    onClick={() => void handleAddToMyTeam(r)}
                    className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {addingDocId === r.documentId
                      ? 'Adding...'
                      : `+ Add to ${myTeams.find((t) => t.documentId === selectedTeamId)?.name ?? myTeams[0].name}`}
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    {isMine && r.myTeamNames && r.myTeamNames.length > 0
                      ? `In: ${r.myTeamNames.join(', ')}`
                      : `Upcoming: ${r.availability.upcomingAllocationsCount} • Completed: ${r.availability.completedAssignmentsCount}`}
                  </span>
                )}
                <Link
                  href={`/manager/resources/${r.documentId}`}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  View Profile →
                </Link>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
