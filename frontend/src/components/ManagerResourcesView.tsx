'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RoleIconBadge } from './Badges';
import type { ResourceWithAvailability } from '@/types/teampulse';

export default function ManagerResourcesView() {
  const router = useRouter();
  const [resources, setResources] = useState<ResourceWithAvailability[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Invite Resource form
  const [showInvite, setShowInvite] = useState(false);
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invDesignation, setInvDesignation] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadResources = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ pageSize: '100' });
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());

      const res = await fetch(`/api/resources?${qs.toString()}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load company resources');
      } else {
        setResources(Array.isArray(json.data) ? json.data : []);
      }
    } catch {
      setError('Unable to load company resources');
    } finally {
      setLoading(false);
    }
  }, [router, search, statusFilter]);

  useEffect(() => {
    void Promise.resolve().then(() => loadResources());
  }, [loadResources]);

  async function handleInviteResource(e: React.FormEvent) {
    e.preventDefault();
    if (inviting) return;
    setInviting(true);
    setError(null);
    setFeedback(null);
    setInviteLink(null);
    try {
      const res = await fetch('/api/company/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: invEmail.trim(),
          displayName: invName.trim() || undefined,
          designation: invDesignation.trim() || undefined,
          invitedRole: 'RESOURCE',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to create invitation');
        return;
      }
      const token = json.inviteToken as string | undefined;
      if (token && typeof window !== 'undefined') {
        setInviteLink(`${window.location.origin}/resource/signup?token=${encodeURIComponent(token)}`);
      }
      setInvEmail('');
      setInvName('');
      setInvDesignation('');
      setFeedback('Resource invitation created.');
    } finally {
      setInviting(false);
    }
  }

  async function handleToggleStatus(resource: ResourceWithAvailability) {
    if (!resource.documentId || togglingId) return;
    const nextStatus = resource.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setTogglingId(resource.documentId);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/company/members/${encodeURIComponent(resource.documentId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update resource status');
        return;
      }
      setFeedback(`${resource.displayName} is now ${nextStatus}.`);
      await loadResources();
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Resource Directory</h2>
          <p className="text-xs text-slate-500">
            Manage all workspace Resources, invite new members, and view their project assignments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowInvite((v) => !v)}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
        >
          {showInvite ? 'Close Invite Form' : '+ Invite Resource'}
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
      {inviteLink && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-900">
          <p className="font-semibold">Share this single-use invitation link:</p>
          <p className="mt-1 break-all font-mono">{inviteLink}</p>
        </div>
      )}

      {showInvite && (
        <form
          onSubmit={handleInviteResource}
          className="grid gap-3 rounded-3xl border border-indigo-200 bg-white p-5 shadow-sm sm:grid-cols-4"
        >
          <input
            type="email"
            required
            value={invEmail}
            onChange={(e) => setInvEmail(e.target.value)}
            placeholder="Enter resource email"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={invName}
            onChange={(e) => setInvName(e.target.value)}
            placeholder="Enter full name (optional)"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={invDesignation}
            onChange={(e) => setInvDesignation(e.target.value)}
            placeholder="Designation (optional)"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={inviting}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {inviting ? 'Inviting...' : 'Send Invite Link'}
          </button>
        </form>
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
      </div>

      {loading ? (
        <div className="rounded-3xl bg-white/80 p-6 text-sm text-slate-500">Loading resources...</div>
      ) : resources.length === 0 ? (
        <div className="rounded-3xl bg-white/80 p-8 text-center text-sm text-slate-500">
          No Resources found in your workspace.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {resources.map((r) => {
            const activeAllocs = (r.allocations ?? []).filter((a) => a.status === 'ACTIVE');
            return (
              <div
                key={r.documentId ?? r.user?.email}
                className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        href={`/manager/resources/${r.documentId}`}
                        className="inline-flex items-center gap-2 text-base font-bold text-slate-900 hover:text-indigo-700"
                      >
                        <RoleIconBadge membershipType="RESOURCE" size="sm" />
                        <span>{r.displayName}</span>
                      </Link>
                      <p className="text-xs text-slate-500">{r.user?.email}</p>
                      {r.designation && (
                        <p className="text-[11px] text-slate-400">{r.designation}</p>
                      )}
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

                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3 text-center text-xs">
                    <div>
                      <span className="block text-slate-500">Active Projects</span>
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

                  <div className="mt-3 space-y-1 text-xs text-slate-600">
                    {activeAllocs.length === 0 ? (
                      <p className="text-slate-400">No active project assignments.</p>
                    ) : (
                      activeAllocs.slice(0, 3).map((a) => (
                        <div key={a.documentId} className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-slate-800">
                            {a.project?.projectKey} — {a.responsibility}
                          </span>
                          <span className="shrink-0 text-[11px] text-slate-400">
                            {a.plannedStartDate} → {a.plannedEndDate}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    disabled={togglingId === r.documentId}
                    onClick={() => void handleToggleStatus(r)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-60 ${
                      r.status === 'ACTIVE'
                        ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                        : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    {togglingId === r.documentId
                      ? 'Updating...'
                      : r.status === 'ACTIVE'
                        ? 'Deactivate'
                        : 'Activate'}
                  </button>
                  <Link
                    href={`/manager/resources/${r.documentId}`}
                    className="text-xs font-semibold text-indigo-600 hover:underline"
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
