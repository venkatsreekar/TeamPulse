'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ResourceWithAvailability } from '@/types/teampulse';

export default function ResourceMyProjectsView() {
  const router = useRouter();
  const [profile, setProfile] = useState<ResourceWithAvailability | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/resources/me', { cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace('/resource/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (!active) return;
        if (!res.ok || !json.data) {
          setError(json.error || 'Unable to load your projects');
        } else {
          setProfile(json.data as ResourceWithAvailability);
        }
      })
      .catch(() => {
        if (active) setError('Unable to load your projects');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  if (loading) {
    return <div className="rounded-3xl bg-white p-6 text-sm text-slate-500">Loading your projects...</div>;
  }

  if (error || !profile) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        {error || 'Unable to load your projects'}
      </div>
    );
  }

  const allocations = profile.allocations ?? [];
  const active = allocations.filter((a) => a.status === 'ACTIVE' || a.status === 'PLANNED' || a.status === 'ON_HOLD');
  const history = allocations.filter((a) => a.status === 'COMPLETED' || a.status === 'CANCELLED');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">My Projects</h2>
        <p className="text-xs text-slate-500">
          Projects assigned to you, along with your responsibility and assignment dates.
        </p>
      </div>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Active Projects</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {profile.availability.activeProjectsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Upcoming</p>
          <p className="mt-1 text-2xl font-bold text-indigo-700">
            {profile.availability.upcomingAllocationsCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Completed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {profile.availability.completedAssignmentsCount}
          </p>
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-bold text-slate-900">
          Current &amp; Upcoming Assignments ({active.length})
        </h3>
        {active.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">You are not assigned to any active projects yet.</p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {active.map((a) => (
              <div
                key={a.documentId}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-indigo-700">
                      {a.project?.projectKey || 'PRJ'}
                    </span>
                    <h4 className="text-base font-bold text-slate-900">
                      {a.project?.name || 'Project'}
                    </h4>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                    {a.status}
                  </span>
                </div>
                <p className="mt-2 text-slate-700">
                  <strong>Responsibility:</strong> {a.responsibility}
                </p>
                <p className="mt-1 text-slate-600">
                  <strong>Project Status:</strong> {a.project?.status || '—'} •{' '}
                  <strong>Priority:</strong> {a.project?.priority || '—'}
                </p>
                <p className="mt-1 text-slate-500">
                  <strong>Planned:</strong> {a.plannedStartDate} → {a.plannedEndDate}
                </p>
                {(a.actualStartDate || a.actualEndDate) && (
                  <p className="mt-0.5 text-slate-500">
                    <strong>Actual:</strong> {a.actualStartDate || '—'} → {a.actualEndDate || '—'}
                  </p>
                )}
                {a.status === 'ACTIVE' && a.project?.documentId && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      href={`/resource/projects/${encodeURIComponent(a.project.documentId)}`}
                      className="rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
                    >
                      Project &amp; KT Resources
                    </Link>
                    <Link
                      href={`/resource/issues?project=${encodeURIComponent(a.project.documentId)}`}
                      className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      Report Issue
                    </Link>
                    <Link
                      href="/resource/daily-updates"
                      className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-indigo-600 hover:bg-indigo-50"
                    >
                      Post Daily Update
                    </Link>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {history.length > 0 && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-bold text-slate-900">
            Past Assignments ({history.length})
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            {history.map((a) => (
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
