'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RoleIconBadge } from './Badges';
import type { CompanyMembershipSummary, TeamStatus, TeamSummary } from '@/types/teampulse';

const STATUS_BADGE: Record<TeamStatus, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-700',
  INACTIVE: 'bg-amber-100 text-amber-800',
  ARCHIVED: 'bg-slate-200 text-slate-600',
};

export default function ManagerTeamsView() {
  const router = useRouter();
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [members, setMembers] = useState<CompanyMembershipSummary[]>([]);
  const [currentRole, setCurrentRole] = useState<string | null>(null);
  const [currentMembershipDocId, setCurrentMembershipDocId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create form
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedResources, setSelectedResources] = useState<string[]>([]);
  const [selectedManagers, setSelectedManagers] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ pageSize: '100' });
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());

      const [teamsRes, memRes, meRes] = await Promise.all([
        fetch(`/api/teams?${qs.toString()}`, { cache: 'no-store' }),
        fetch('/api/company/members?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
        fetch('/api/auth/me', { cache: 'no-store' }),
      ]);
      if (teamsRes.status === 401 || memRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }
      const teamsJson = await teamsRes.json().catch(() => ({}));
      const memJson = await memRes.json().catch(() => ({}));
      const meJson = await meRes.json().catch(() => ({}));
      const meMembership = meJson.membership ?? meJson.user?.membership;
      if (meRes.ok && meMembership) {
        setCurrentRole(meMembership.membershipType ?? null);
        setCurrentMembershipDocId(meMembership.documentId ?? null);
      }
      if (!teamsRes.ok) {
        setError(teamsJson.error || 'Failed to load teams');
      } else {
        setTeams(Array.isArray(teamsJson.data) ? teamsJson.data : []);
      }
      if (memRes.ok) {
        setMembers(Array.isArray(memJson.data) ? memJson.data : []);
      }
    } catch {
      setError('Unable to load teams');
    } finally {
      setLoading(false);
    }
  }, [router, search, statusFilter]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  function toggleId(list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, id: string) {
    setList((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          memberDocumentIds: selectedResources,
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
        setError(json.error || 'Failed to create team');
        return;
      }
      setName('');
      setDescription('');
      setSelectedResources([]);
      setSelectedManagers([]);
      setCreateOpen(false);
      setFeedback(`Team "${json.data?.name}" created.`);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleArchive(docId: string, teamName: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/teams/${encodeURIComponent(docId)}/archive`, {
      method: 'POST',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to archive team');
      return;
    }
    setFeedback(`Archived team "${teamName}".`);
    await loadData();
  }

  const activeResources = members.filter((m) => m.membershipType === 'RESOURCE' && m.documentId);
  const activeManagers = members.filter(
    (m) => (m.membershipType === 'PRIMARY_OWNER' || m.membershipType === 'MANAGER') && m.documentId
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Company Teams</h2>
          <p className="text-xs text-slate-500">
            Organize company Resources into teams and assign overseeing Managers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen((prev) => !prev)}
          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          {createOpen ? 'Close Form' : '+ Create Team'}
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
          onSubmit={handleCreateTeam}
          className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md"
        >
          <h3 className="text-base font-bold text-slate-900">New Team</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter team name"
              required
              minLength={2}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Enter description (optional)"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">Assign Managers</p>
              {currentRole === 'PRIMARY_OWNER' ? (
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs">
                  {activeManagers.length === 0 ? (
                    <p className="text-slate-400">No active managers found.</p>
                  ) : (
                    activeManagers.map((m) => (
                      <label key={m.documentId!} className="flex items-center gap-2 rounded-md px-1 py-0.5 transition-colors hover:bg-white">
                        <input
                          type="checkbox"
                          checked={selectedManagers.includes(m.documentId!)}
                          onChange={() => toggleId(selectedManagers, setSelectedManagers, m.documentId!)}
                        />
                        <RoleIconBadge membershipType={m.membershipType} size="xs" />
                        <span>
                          {m.displayName} ({m.membershipType})
                        </span>
                      </label>
                    ))
                  )}
                </div>
              ) : (
                <div className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs text-slate-700">
                  {(() => {
                    const selfManager = activeManagers.find(
                      (m) => m.documentId === currentMembershipDocId
                    );
                    return (
                      <>
                        <RoleIconBadge membershipType="MANAGER" size="xs" />
                        <span>
                          <span className="font-semibold text-slate-900">
                            {selfManager?.displayName ?? 'You'}
                          </span>{' '}
                          (assigned automatically)
                        </span>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-700">Add Resource Members</p>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-xs">
                {activeResources.length === 0 ? (
                  <p className="text-slate-400">No active resources found.</p>
                ) : (
                  activeResources.map((m) => (
                    <label key={m.documentId!} className="flex items-center gap-2 rounded-md px-1 py-0.5 transition-colors hover:bg-white">
                      <input
                        type="checkbox"
                        checked={selectedResources.includes(m.documentId!)}
                        onChange={() => toggleId(selectedResources, setSelectedResources, m.documentId!)}
                      />
                      <RoleIconBadge membershipType={m.membershipType} size="xs" />
                      <span>
                        {m.displayName} ({m.user?.email})
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? 'Creating...' : 'Create Team'}
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search teams..."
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
          <option value="ARCHIVED">ARCHIVED</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-3xl border border-white/80 bg-white/80 p-6 text-sm text-slate-500">
          Loading teams...
        </div>
      ) : teams.length === 0 ? (
        <div className="rounded-3xl border border-white/80 bg-white/80 p-8 text-center text-sm text-slate-500">
          No teams found. Create your first team to organize Resources.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {teams.map((t) => {
            const canManage =
              currentRole === 'PRIMARY_OWNER' ||
              Boolean(
                currentMembershipDocId &&
                  t.managers.some((m) => m.documentId === currentMembershipDocId)
              );
            return (
            <div
              key={t.documentId}
              className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white/90 p-5 shadow-sm backdrop-blur-md transition duration-150 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/manager/teams/${t.documentId}`}
                    className="text-base font-bold text-slate-900 hover:text-blue-700"
                  >
                    {t.name}
                  </Link>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      STATUS_BADGE[t.status] ?? STATUS_BADGE.ACTIVE
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
                {t.description && <p className="mt-1.5 text-xs text-slate-600">{t.description}</p>}
                <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                  <span>Managers: {t.managers.length}</span>
                  <span>Resources: {t.members.length}</span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <Link
                  href={`/manager/teams/${t.documentId}`}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  {canManage ? 'Manage Team →' : 'View Team →'}
                </Link>
                {!canManage ? (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                    View only
                  </span>
                ) : (
                  t.status !== 'ARCHIVED' && (
                    <button
                      type="button"
                      onClick={() => handleArchive(t.documentId, t.name)}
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
