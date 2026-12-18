'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { CurrentWorkItem, ResourceWithAvailability } from '@/types/teampulse';

export default function ManagerResourceDetailView({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [resource, setResource] = useState<ResourceWithAvailability | null>(null);
  const [currentWork, setCurrentWork] = useState<CurrentWorkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`/api/resources/${encodeURIComponent(documentId)}`, { cache: 'no-store' }),
      fetch(`/api/task-assignments/current-work?resourceDocumentId=${encodeURIComponent(documentId)}`, {
        cache: 'no-store',
      }),
    ])
      .then(async ([res, cwRes]) => {
        if (res.status === 401) {
          router.replace('/manager/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        const cwJson = await cwRes.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !json.data) {
          setError(json.error || 'Resource not found');
        } else {
          setResource(json.data);
          if (cwRes.ok && Array.isArray(cwJson.data)) {
            setCurrentWork(cwJson.data);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load resource details');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, router]);

  if (loading) {
    return <div className="rounded-3xl bg-white/80 p-6 text-sm text-slate-500">Loading resource...</div>;
  }

  if (!resource) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || 'Resource not found'}
        </div>
        <Link href="/manager/resources" className="text-xs font-semibold text-blue-600 hover:underline">
          ← Back to Resources
        </Link>
      </div>
    );
  }

  const allocs = resource.allocations ?? [];
  const audits = resource.overrideAudits ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link href="/manager/resources" className="text-xs font-semibold text-blue-600 hover:underline">
          ← Back to Resources
        </Link>
        <Link
          href="/manager/allocations"
          className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          Manage Allocations
        </Link>
      </div>

      <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{resource.displayName}</h2>
            <p className="text-xs text-slate-500">
              {resource.user?.email} • {resource.designation ?? 'Resource'} •{' '}
              {resource.department ?? 'General'}
            </p>
            <p className="mt-2 text-xs text-slate-600">
              <span className="font-semibold">Teams:</span>{' '}
              {resource.teams.length > 0 ? resource.teams.map((t) => t.name).join(', ') : 'None'}
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              resource.status === 'ACTIVE'
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-slate-200 text-slate-600'
            }`}
          >
            {resource.status}
          </span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-slate-50 p-3 text-center">
            <span className="block text-[11px] font-semibold text-slate-500">Current Allocated</span>
            <span
              className={`mt-1 block text-lg font-bold ${
                resource.availability.isOverAllocated ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {resource.availability.totalAllocatedPercent}%
            </span>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3 text-center">
            <span className="block text-[11px] font-semibold text-slate-500">Remaining Capacity</span>
            <span className="mt-1 block text-lg font-bold text-emerald-700">
              {resource.availability.remainingCapacityPercent}%
            </span>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3 text-center">
            <span className="block text-[11px] font-semibold text-slate-500">Upcoming</span>
            <span className="mt-1 block text-lg font-bold text-slate-900">
              {resource.availability.upcomingAllocationsCount}
            </span>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3 text-center">
            <span className="block text-[11px] font-semibold text-slate-500">Completed</span>
            <span className="mt-1 block text-lg font-bold text-slate-900">
              {resource.availability.completedAssignmentsCount}
            </span>
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <h3 className="text-base font-bold text-slate-900">
          Project Allocations & Assignment History ({allocs.length})
        </h3>
        {allocs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No project allocations recorded.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Project</th>
                  <th className="py-2 pr-3">Responsibility</th>
                  <th className="py-2 pr-3">Allocation</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Planned Dates</th>
                  <th className="py-2">Actual Dates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allocs.map((a) => (
                  <tr key={a.documentId}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">
                      {a.project ? `${a.project.projectKey} — ${a.project.name}` : '—'}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{a.responsibility}</td>
                    <td className="py-2.5 pr-3 font-bold text-slate-900">{a.allocationPercent}%</td>
                    <td className="py-2.5 pr-3 font-semibold">{a.status}</td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {a.plannedStartDate} → {a.plannedEndDate}
                    </td>
                    <td className="py-2.5 text-slate-500">
                      {a.actualStartDate || a.actualEndDate
                        ? `${a.actualStartDate ?? '—'} → ${a.actualEndDate ?? '—'}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {audits.length > 0 && (
        <section className="rounded-3xl border border-amber-200 bg-amber-50/70 p-6 shadow-sm">
          <h3 className="text-base font-bold text-amber-900">
            Capacity Override History ({audits.length})
          </h3>
          <div className="mt-3 space-y-2 text-xs text-amber-900">
            {audits.map((aud) => (
              <div key={aud.documentId} className="rounded-2xl bg-white/80 p-3">
                <p className="font-semibold">
                  {aud.project?.projectKey}: {aud.previousTotalPercent}% → {aud.newTotalPercent}% (
                  {aud.allocationPercentBefore}% → {aud.allocationPercentAfter}%)
                </p>
                <p className="mt-1 text-slate-700">Reason: {aud.overrideReason}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  By {aud.manager?.displayName ?? 'Manager'} on{' '}
                  {new Date(aud.overriddenAt).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Current Work & Task History */}
      <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <h3 className="text-base font-bold text-slate-900">
          Current Work & Assigned Tasks ({currentWork.length})
        </h3>
        {currentWork.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No active project allocations or task assignments.</p>
        ) : (
          <div className="mt-3 space-y-2.5 text-xs">
            {currentWork.map((cw, idx) => (
              <div key={cw.project?.documentId ?? idx} className="rounded-2xl bg-slate-50 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    {cw.project?.projectKey} — {cw.project?.name} ({cw.responsibility})
                  </span>
                  <span className="text-slate-500">{cw.allocationPercent}%</span>
                </div>
                <div className="mt-1.5">
                  {cw.currentFocusTask ? (
                    <span className="font-semibold text-emerald-700">
                      Current Focus: {cw.currentFocusTask.title} ({cw.currentFocusTask.status} •{' '}
                      {cw.currentFocusTask.progressPercent}%)
                    </span>
                  ) : (
                    <span className="italic text-slate-500">No current task selected</span>
                  )}
                </div>
                {cw.otherAssignedTasks.length > 0 && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Other tasks: {cw.otherAssignedTasks.map((t) => `${t.title} (${t.status})`).join(', ')}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
