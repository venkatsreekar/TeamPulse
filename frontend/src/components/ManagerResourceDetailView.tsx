'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RoleIconBadge } from './Badges';
import type { ResourceWithAvailability } from '@/types/teampulse';

export default function ManagerResourceDetailView({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [resource, setResource] = useState<ResourceWithAvailability | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/resources/${encodeURIComponent(documentId)}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data) {
        setError(json.error || 'Resource not found');
        return;
      }
      setResource(json.data as ResourceWithAvailability);
    } catch {
      setError('Unable to load resource profile');
    } finally {
      setLoading(false);
    }
  }, [documentId, router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  async function handleToggleStatus() {
    if (!resource?.documentId || toggling) return;
    const nextStatus = resource.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setToggling(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/company/members/${encodeURIComponent(resource.documentId)}/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update status');
        return;
      }
      setFeedback(`Status updated to ${nextStatus}.`);
      await loadData();
    } finally {
      setToggling(false);
    }
  }

  if (loading) {
    return <div className="rounded-3xl bg-white p-6 text-sm text-slate-500">Loading resource profile...</div>;
  }

  if (!resource) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || 'Resource not found'}
        </div>
        <Link href="/manager/resources" className="text-xs font-semibold text-indigo-600 hover:underline">
          ← Back to Resources
        </Link>
      </div>
    );
  }

  const allocs = resource.allocations ?? [];
  const activeAllocs = allocs.filter((a) => a.status === 'ACTIVE' || a.status === 'PLANNED' || a.status === 'ON_HOLD');
  const historyAllocs = allocs.filter((a) => a.status === 'COMPLETED' || a.status === 'CANCELLED');

  return (
    <div className="space-y-6">
      <Link href="/manager/resources" className="inline-block text-xs font-semibold text-indigo-600 hover:underline">
        ← Back to Resources
      </Link>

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

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <RoleIconBadge membershipType="RESOURCE" size="sm" />
              <h2 className="text-2xl font-bold text-slate-900">{resource.displayName}</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  resource.status === 'ACTIVE'
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {resource.status}
              </span>
            </div>
            <p className="text-sm text-slate-600">{resource.user?.email}</p>
            <p className="text-xs text-slate-500">
              {resource.designation || 'Resource'} • {resource.department || 'Workspace'}
            </p>
          </div>
          <button
            type="button"
            disabled={toggling}
            onClick={() => void handleToggleStatus()}
            className={`rounded-xl border px-4 py-2 text-xs font-semibold transition disabled:opacity-60 ${
              resource.status === 'ACTIVE'
                ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            {toggling
              ? 'Updating...'
              : resource.status === 'ACTIVE'
                ? 'Deactivate Resource'
                : 'Activate Resource'}
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-slate-50 p-4">
            <span className="text-xs font-medium text-slate-500">Active Projects</span>
            <span className="mt-1 block text-2xl font-bold text-slate-900">
              {resource.availability.activeProjectsCount}
            </span>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <span className="text-xs font-medium text-slate-500">Upcoming Assignments</span>
            <span className="mt-1 block text-2xl font-bold text-indigo-700">
              {resource.availability.upcomingAllocationsCount}
            </span>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <span className="text-xs font-medium text-slate-500">Completed Assignments</span>
            <span className="mt-1 block text-2xl font-bold text-emerald-700">
              {resource.availability.completedAssignmentsCount}
            </span>
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-bold text-slate-900">
          Assigned Projects ({activeAllocs.length})
        </h3>
        {activeAllocs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No active or upcoming project assignments.</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {activeAllocs.map((a) => (
              <Link
                key={a.documentId}
                href={a.project ? `/manager/projects/${a.project.documentId}` : '/manager/projects'}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs transition hover:border-indigo-300 hover:bg-white"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-indigo-700">{a.project?.projectKey}</span>
                    <h4 className="text-sm font-bold text-slate-900">{a.project?.name}</h4>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                    {a.status}
                  </span>
                </div>
                <p className="mt-2 text-slate-700">
                  <strong>Responsibility:</strong> {a.responsibility}
                </p>
                <p className="mt-1 text-slate-500">
                  {a.plannedStartDate} → {a.plannedEndDate}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {historyAllocs.length > 0 && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">
            Assignment History ({historyAllocs.length})
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            {historyAllocs.map((a) => (
              <div
                key={a.documentId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5"
              >
                <span className="font-semibold text-slate-800">
                  {a.project?.projectKey} — {a.project?.name} ({a.responsibility})
                </span>
                <span className="text-slate-500">
                  {a.status} • {a.plannedStartDate} → {a.plannedEndDate}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
