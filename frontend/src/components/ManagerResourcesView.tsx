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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Resource Directory & Capacity</h2>
          <p className="text-xs text-slate-500">
            Track Resource availability, current project workload, and remaining capacity.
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

      <div className="flex flex-wrap gap-3">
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
          No Resources found in your company.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {resources.map((r) => (
            <div
              key={r.documentId ?? r.user?.email}
              className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white/90 p-5 shadow-sm backdrop-blur-md transition duration-150 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link
                      href={`/manager/resources/${r.documentId}`}
                      className="inline-flex items-center gap-2 text-base font-bold text-slate-900 hover:text-blue-700"
                    >
                      <RoleIconBadge membershipType="RESOURCE" size="sm" />
                      <span>{r.displayName}</span>
                    </Link>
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
                    <span className="block text-slate-500">Allocated</span>
                    <span
                      className={`font-bold ${
                        r.availability.isOverAllocated ? 'text-rose-700' : 'text-slate-900'
                      }`}
                    >
                      {r.availability.totalAllocatedPercent}%
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-500">Remaining</span>
                    <span className="font-bold text-emerald-700">
                      {r.availability.remainingCapacityPercent}%
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-500">Active Proj</span>
                    <span className="font-bold text-slate-900">
                      {r.availability.activeProjectsCount}
                    </span>
                  </div>
                </div>

                <div className="mt-3 text-xs text-slate-600">
                  <span className="font-semibold">Teams:</span>{' '}
                  {r.teams.length > 0 ? r.teams.map((t) => t.name).join(', ') : 'None'}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="text-[11px] text-slate-400">
                  Upcoming: {r.availability.upcomingAllocationsCount} • Completed:{' '}
                  {r.availability.completedAssignmentsCount}
                </span>
                <Link
                  href={`/manager/resources/${r.documentId}`}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  View Profile →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
