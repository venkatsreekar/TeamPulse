'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RoleIconBadge } from './Badges';
import type {
  CompanyMembershipSummary,
  ResourceWithAvailability,
  TeamStatus,
  TeamSummary,
} from '@/types/teampulse';

export default function ManagerTeamDetailView({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [team, setTeam] = useState<TeamSummary | null>(null);
  const [companyMembers, setCompanyMembers] = useState<CompanyMembershipSummary[]>([]);
  const [resourceDirectory, setResourceDirectory] = useState<ResourceWithAvailability[]>([]);
  const [currentRole, setCurrentRole] = useState<string | null>(null);
  const [currentMembershipDocId, setCurrentMembershipDocId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TeamStatus>('ACTIVE');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [managerIds, setManagerIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [teamRes, memRes, resDirRes, meRes] = await Promise.all([
        fetch(`/api/teams/${encodeURIComponent(documentId)}`, { cache: 'no-store' }),
        fetch('/api/company/members?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
        fetch('/api/resources?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
        fetch('/api/auth/me', { cache: 'no-store' }),
      ]);
      if (teamRes.status === 401 || memRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }
      const teamJson = await teamRes.json().catch(() => ({}));
      const memJson = await memRes.json().catch(() => ({}));
      const resDirJson = await resDirRes.json().catch(() => ({}));
      const meJson = await meRes.json().catch(() => ({}));
      const meMembership = meJson.membership ?? meJson.user?.membership;
      if (meRes.ok && meMembership) {
        setCurrentRole(meMembership.membershipType ?? null);
        setCurrentMembershipDocId(meMembership.documentId ?? null);
      }
      if (!teamRes.ok || !teamJson.data) {
        setError(teamJson.error || 'Team not found');
        return;
      }
      const t = teamJson.data as TeamSummary;
      setTeam(t);
      setName(t.name);
      setDescription(t.description ?? '');
      setStatus(t.status);
      setMemberIds(t.members.map((m) => m.documentId!).filter(Boolean));
      setManagerIds(t.managers.map((m) => m.documentId!).filter(Boolean));
      if (memRes.ok) {
        setCompanyMembers(Array.isArray(memJson.data) ? memJson.data : []);
      }
      if (resDirRes.ok) {
        setResourceDirectory(Array.isArray(resDirJson.data) ? resDirJson.data : []);
      }
    } catch {
      setError('Unable to load team details');
    } finally {
      setLoading(false);
    }
  }, [documentId, router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  function toggleId(list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, id: string) {
    setList((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/teams/${encodeURIComponent(documentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          status,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update team');
        return;
      }
      setFeedback('Team details updated.');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveMembers() {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/teams/${encodeURIComponent(documentId)}/members`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberDocumentIds: memberIds }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update team members');
        return;
      }
      setFeedback('Team Resource members updated.');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveManagers() {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/teams/${encodeURIComponent(documentId)}/managers`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ managerDocumentIds: managerIds }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update team managers');
        return;
      }
      setFeedback('Team Managers updated.');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  const isOwner = currentRole === 'PRIMARY_OWNER';
  const activeResources = companyMembers.filter((m) => m.membershipType === 'RESOURCE' && m.documentId);
  const resourceMetaById = new Map(
    resourceDirectory.filter((r) => r.documentId).map((r) => [r.documentId!, r])
  );
  const currentTeamMemberSet = new Set(team?.members.map((m) => m.documentId!).filter(Boolean) ?? []);
  const selectableResources = isOwner
    ? activeResources
    : activeResources.filter((m) => {
        if (currentTeamMemberSet.has(m.documentId!)) return true;
        const meta = resourceMetaById.get(m.documentId!);
        if (!meta) return false;
        return meta.teams.length === 0 || meta.isInMyTeam === true;
      });
  const hiddenOtherTeamCount = activeResources.length - selectableResources.length;
  const activeManagers = companyMembers.filter(
    (m) => (m.membershipType === 'PRIMARY_OWNER' || m.membershipType === 'MANAGER') && m.documentId
  );

  if (loading) {
    return <div className="rounded-3xl bg-white/80 p-6 text-sm text-slate-500">Loading team...</div>;
  }

  if (!team) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || 'Team not found'}
        </div>
        <Link href="/manager/teams" className="text-xs font-semibold text-blue-600 hover:underline">
          ← Back to Teams
        </Link>
      </div>
    );
  }

  const canManageTeam =
    currentRole === 'PRIMARY_OWNER' ||
    Boolean(
      currentMembershipDocId &&
        team.managers.some((m) => m.documentId === currentMembershipDocId)
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/manager/teams" className="text-xs font-semibold text-blue-600 hover:underline">
          ← Back to Teams
        </Link>
        {!canManageTeam && (
          <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            View only (not assigned as Manager)
          </span>
        )}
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

      {canManageTeam ? (
        <form
          onSubmit={handleSaveDetails}
          className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md"
        >
          <h2 className="text-lg font-bold text-slate-900">Team Details</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TeamStatus)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="INACTIVE">INACTIVE</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </select>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Enter description (optional)"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            Save Details
          </button>
        </form>
      ) : (
        <section className="space-y-2 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-bold text-slate-900">{team.name}</h2>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              {team.status}
            </span>
          </div>
          <p className="text-sm text-slate-600">
            {team.description || 'No description provided.'}
          </p>
        </section>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <section className="space-y-3 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
          <h3 className="text-base font-bold text-slate-900">
            Assigned Managers ({canManageTeam && currentRole === 'PRIMARY_OWNER' ? managerIds.length : team.managers.length})
          </h3>
          {canManageTeam && currentRole === 'PRIMARY_OWNER' ? (
            <>
              <div className="max-h-56 space-y-1.5 overflow-y-auto text-sm">
                {activeManagers.map((m) => (
                  <label key={m.documentId!} className="flex items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-indigo-50/50">
                    <input
                      type="checkbox"
                      checked={managerIds.includes(m.documentId!)}
                      onChange={() => toggleId(managerIds, setManagerIds, m.documentId!)}
                    />
                    <RoleIconBadge membershipType={m.membershipType} size="xs" />
                    <span>
                      {m.displayName} <span className="text-xs text-slate-500">({m.membershipType})</span>
                    </span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveManagers}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                Save Managers
              </button>
            </>
          ) : (
            <div className="space-y-1.5 text-sm">
              {team.managers.length === 0 ? (
                <p className="text-xs text-slate-400">No managers assigned.</p>
              ) : (
                team.managers.map((m) => (
                  <div
                    key={m.documentId ?? m.user?.email}
                    className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2"
                  >
                    <RoleIconBadge membershipType={m.membershipType} size="xs" />
                    <span className="font-medium text-slate-900">{m.displayName}</span>
                    {m.user?.email && (
                      <span className="text-xs text-slate-500">({m.user.email})</span>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
          <h3 className="text-base font-bold text-slate-900">
            Resource Members ({canManageTeam ? memberIds.length : team.members.length})
          </h3>
          {canManageTeam ? (
            <>
              <div className="max-h-56 space-y-1.5 overflow-y-auto text-sm">
                {selectableResources.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No available or unassigned Resources right now.
                  </p>
                ) : (
                  selectableResources.map((m) => {
                    const meta = resourceMetaById.get(m.documentId!);
                    const isUnassigned = meta && meta.teams.length === 0;
                    return (
                      <label key={m.documentId!} className="flex items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-emerald-50/50">
                        <input
                          type="checkbox"
                          checked={memberIds.includes(m.documentId!)}
                          onChange={() => toggleId(memberIds, setMemberIds, m.documentId!)}
                        />
                        <RoleIconBadge membershipType={m.membershipType} size="xs" />
                        <span>
                          {m.displayName}{' '}
                          <span className="text-xs text-slate-500">({m.user?.email})</span>
                        </span>
                        {isUnassigned && (
                          <span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                            New / Available
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
              {hiddenOtherTeamCount > 0 && (
                <p className="text-[11px] text-slate-500">
                  {hiddenOtherTeamCount} resource(s) already belong to another team. Only the Primary Owner can move or share them across teams.
                </p>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveMembers}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                Save Members
              </button>
            </>
          ) : (
            <div className="space-y-1.5 text-sm">
              {team.members.length === 0 ? (
                <p className="text-xs text-slate-400">No Resource members in this team.</p>
              ) : (
                team.members.map((m) => (
                  <div
                    key={m.documentId ?? m.user?.email}
                    className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2"
                  >
                    <RoleIconBadge membershipType={m.membershipType} size="xs" />
                    <span className="font-medium text-slate-900">{m.displayName}</span>
                    {m.user?.email && (
                      <span className="text-xs text-slate-500">({m.user.email})</span>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
