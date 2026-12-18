'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type {
  CompanyMembershipSummary,
  DailyLogStatus,
  DailyLogSummary,
  ProjectSummary,
  ResourceWithAvailability,
} from '@/types/teampulse';

function getErrorMessage(json: unknown, fallback: string): string {
  const data = json as { error?: string | { message?: string } } | null;
  if (typeof data?.error === 'string' && data.error) return data.error;
  if (data?.error && typeof data.error === 'object' && typeof data.error.message === 'string' && data.error.message) {
    return data.error.message;
  }
  return fallback;
}

export default function ManagerDailyUpdatesView() {
  const [updates, setUpdates] = useState<DailyLogSummary[]>([]);
  const [resources, setResources] = useState<CompanyMembershipSummary[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [resourceFilter, setResourceFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | DailyLogStatus>('');

  useEffect(() => {
    let active = true;
    Promise.all([fetch('/api/resources?pageSize=100'), fetch('/api/projects?pageSize=100')])
      .then(async ([resRes, projRes]) => {
        if (!active) return;
        if (resRes.ok) {
          const resJson = await resRes.json();
          const items = Array.isArray(resJson.data) ? (resJson.data as ResourceWithAvailability[]) : [];
          setResources(items);
        }
        if (projRes.ok) {
          const projJson = await projRes.json();
          setProjects(Array.isArray(projJson.data) ? projJson.data : []);
        }
      })
      .catch(() => {
        // Non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ pageSize: '50' });
    if (resourceFilter) params.set('resource', resourceFilter);
    if (projectFilter) params.set('project', projectFilter);
    if (/^2\d{3}-\d{2}-\d{2}$/.test(dateFilter)) params.set('updateDate', dateFilter);
    if (statusFilter) params.set('status', statusFilter);

    fetch(`/api/v2/daily-updates?${params.toString()}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(getErrorMessage(json, 'Failed to load daily updates'));
        }
        return Array.isArray(json.data) ? (json.data as DailyLogSummary[]) : [];
      })
      .then((data) => {
        if (!active) return;
        setUpdates(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load daily updates');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [resourceFilter, projectFilter, dateFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Company Daily Updates</h1>
          <p className="text-sm text-slate-600">
            Review Resource daily progress, planned work, and linked tasks or dependencies.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setResourceFilter('');
            setProjectFilter('');
            setDateFilter('');
            setStatusFilter('');
          }}
          className="self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Reset Filters
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Resource</label>
          <select
            value={resourceFilter}
            onChange={(e) => setResourceFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All Resources</option>
            {resources
              .filter((r) => Boolean(r.documentId))
              .map((r) => (
                <option key={r.documentId!} value={r.documentId!}>
                  {r.displayName || r.user?.email || r.documentId}
                </option>
              ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Project / Scope</label>
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All Scopes</option>
            <option value="GENERAL">General / Company-wide</option>
            {projects.map((p) => (
              <option key={p.documentId} value={p.documentId}>
                {p.projectKey} — {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Update Date</label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as '' | DailyLogStatus)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
          >
            <option value="">All Statuses</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="DRAFT">Draft</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading daily updates...
        </div>
      ) : updates.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-700">No daily updates found</p>
          <p className="mt-1 text-xs text-slate-500">
            Adjust filters or wait for Resources to submit their daily updates.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {updates.map((u) => (
            <div
              key={u.documentId}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-slate-900">
                      {u.resourceMembership?.displayName ||
                        u.resourceMembership?.user?.email ||
                        'Resource'}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        u.status === 'SUBMITTED'
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                          : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                      }`}
                    >
                      {u.status}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {u.project ? `${u.project.projectKey} — ${u.project.name}` : 'General / Company-wide'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Date: {u.updateDate}
                    {u.submittedAt ? ` • Submitted ${new Date(u.submittedAt).toLocaleString()}` : ''}
                  </p>
                </div>

                <Link
                  href={`/manager/daily-updates/${u.documentId}`}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  View Details
                </Link>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Completed Work
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{u.completedWork}</p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Planned Work
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{u.plannedWork}</p>
                </div>
              </div>

              {(u.relatedAssignments.length > 0 || u.relatedDependencies.length > 0) && (
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600">
                  {u.relatedAssignments.map((a) => (
                    <span
                      key={a.documentId}
                      className="rounded-md bg-indigo-50 px-2 py-1 text-indigo-700"
                    >
                      Task: {a.task?.title || a.documentId}
                    </span>
                  ))}
                  {u.relatedDependencies.map((d) => (
                    <span
                      key={d.documentId}
                      className="rounded-md bg-rose-50 px-2 py-1 text-rose-700"
                    >
                      Dependency ({d.category}): {d.externalTitle || d.dependentTask?.title || d.documentId}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
