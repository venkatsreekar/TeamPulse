'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  AllocationStatus,
  ProjectAllocationSummary,
  ProjectSummary,
  ResourceWithAvailability,
  TeamSummary,
} from '@/types/teampulse';

export default function ManagerAllocationsView() {
  const router = useRouter();
  const [allocations, setAllocations] = useState<ProjectAllocationSummary[]>([]);
  const [resources, setResources] = useState<ResourceWithAvailability[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [currentRole, setCurrentRole] = useState<string | null>(null);
  const [currentMembershipDocId, setCurrentMembershipDocId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Assign form
  const [resourceDocId, setResourceDocId] = useState('');
  const [projectDocId, setProjectDocId] = useState('');
  const [responsibility, setResponsibility] = useState('');
  const [status, setStatus] = useState<AllocationStatus>('ACTIVE');
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [plannedEndDate, setPlannedEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Inline edit state
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<AllocationStatus>('ACTIVE');
  const [editResponsibility, setEditResponsibility] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [allocRes, resRes, projRes, teamRes, meRes] = await Promise.all([
        fetch('/api/project-allocations?pageSize=100', { cache: 'no-store' }),
        fetch('/api/resources?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
        fetch('/api/projects?pageSize=100', { cache: 'no-store' }),
        fetch('/api/teams?pageSize=100', { cache: 'no-store' }),
        fetch('/api/auth/me', { cache: 'no-store' }),
      ]);
      if (allocRes.status === 401 || resRes.status === 401 || projRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }

      const [allocJson, resJson, projJson, teamJson, meJson] = await Promise.all([
        allocRes.json().catch(() => ({})),
        resRes.json().catch(() => ({})),
        projRes.json().catch(() => ({})),
        teamRes.json().catch(() => ({})),
        meRes.json().catch(() => ({})),
      ]);

      if (allocRes.ok) setAllocations(Array.isArray(allocJson.data) ? allocJson.data : []);
      if (resRes.ok) setResources(Array.isArray(resJson.data) ? resJson.data : []);
      if (projRes.ok) {
        const list = Array.isArray(projJson.data) ? (projJson.data as ProjectSummary[]) : [];
        setProjects(list.filter((p) => p.status !== 'ARCHIVED'));
      }
      if (teamRes.ok) setTeams(Array.isArray(teamJson.data) ? teamJson.data : []);
      const meMembership = meJson.membership ?? meJson.user?.membership;
      if (meRes.ok && meMembership) {
        setCurrentRole(meMembership.membershipType ?? null);
        setCurrentMembershipDocId(meMembership.documentId ?? null);
      }
    } catch {
      setError('Unable to load project assignments');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  async function submitAllocation(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch('/api/project-allocations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resourceDocumentId: resourceDocId,
          projectDocumentId: projectDocId,
          responsibility: responsibility.trim(),
          status,
          plannedStartDate,
          plannedEndDate,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to assign resource');
        return;
      }

      setResponsibility('');
      setNotes('');
      setFeedback('Resource assigned to project successfully.');
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSaveEdit(docId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/project-allocations/${encodeURIComponent(docId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        responsibility: editResponsibility.trim(),
        status: editStatus,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to update assignment');
      return;
    }
    setEditingDocId(null);
    setFeedback('Assignment updated.');
    await loadData();
  }

  async function handleCancel(docId: string) {
    if (!window.confirm('Cancel this assignment? History will be preserved.')) return;
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/project-allocations/${encodeURIComponent(docId)}/cancel`, {
      method: 'POST',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to cancel assignment');
      return;
    }
    setFeedback('Assignment cancelled.');
    await loadData();
  }

  const isOwner = currentRole === 'PRIMARY_OWNER';
  const managedResourceIds = new Set(
    teams
      .filter((t) =>
        Boolean(
          currentMembershipDocId &&
            t.managers.some((m) => m.documentId === currentMembershipDocId)
        )
      )
      .flatMap((t) => t.members.map((m) => m.documentId).filter(Boolean))
  );
  const selectableResources = isOwner
    ? resources
    : resources.filter((r) => r.documentId && managedResourceIds.has(r.documentId));
  const selectableProjects = isOwner
    ? projects
    : projects.filter((p) =>
        Boolean(
          currentMembershipDocId &&
            p.managers.some((m) => m.documentId === currentMembershipDocId)
        )
      );
  const managedProjectDocIds = new Set(selectableProjects.map((p) => p.documentId));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Project Assignments</h2>
        <p className="text-xs text-slate-500">
          Assign active Resources to projects with clear responsibilities, dates, and assignment status.
        </p>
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

      <form
        onSubmit={submitAllocation}
        className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md"
      >
        <h3 className="text-base font-bold text-slate-900">Assign Resource to Project</h3>
        {!isOwner && (selectableResources.length === 0 || selectableProjects.length === 0) && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {selectableResources.length === 0
              ? 'No active Resources are in teams assigned to you yet. Add Resources to your team first.'
              : 'No active Projects are assigned to you yet.'}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Resource</span>
            <select
              value={resourceDocId}
              onChange={(e) => setResourceDocId(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select Active Resource...</option>
              {selectableResources.map((r) => (
                <option key={r.documentId!} value={r.documentId!}>
                  {r.displayName} ({r.availability.activeProjectsCount} active projects)
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Project</span>
            <select
              value={projectDocId}
              onChange={(e) => setProjectDocId(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select Project...</option>
              {selectableProjects.map((p) => (
                <option key={p.documentId} value={p.documentId}>
                  {p.projectKey} — {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Responsibility</span>
            <input
              type="text"
              value={responsibility}
              onChange={(e) => setResponsibility(e.target.value)}
              placeholder="Enter responsibility"
              required
              minLength={2}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as AllocationStatus)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="PLANNED">PLANNED</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="ON_HOLD">ON_HOLD</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Start Date</span>
            <input
              type="date"
              value={plannedStartDate}
              onChange={(e) => setPlannedStartDate(e.target.value)}
              required
              aria-label="Planned Start Date"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">End Date</span>
            <input
              type="date"
              value={plannedEndDate}
              onChange={(e) => setPlannedEndDate(e.target.value)}
              required
              aria-label="Planned End Date"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </label>

          <label className="block space-y-1 sm:col-span-2 lg:col-span-3">
            <span className="text-xs font-semibold text-slate-600">Notes (optional)</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Enter notes (optional)"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {submitting ? 'Assigning...' : 'Assign Resource'}
        </button>
      </form>

      <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <h3 className="text-base font-bold text-slate-900">
          All Company Assignments ({allocations.length})
        </h3>
        {loading ? (
          <p className="mt-3 text-xs text-slate-500">Loading assignments...</p>
        ) : allocations.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No assignments yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Resource</th>
                  <th className="py-2 pr-3">Project</th>
                  <th className="py-2 pr-3">Responsibility</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Dates</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allocations.map((a) => {
                  const canEdit =
                    isOwner ||
                    Boolean(a.project?.documentId && managedProjectDocIds.has(a.project.documentId));
                  const isEditing = editingDocId === a.documentId;
                  return (
                    <tr key={a.documentId}>
                      <td className="py-2.5 pr-3 font-semibold text-slate-900">
                        {a.resourceMembership?.displayName ?? 'Resource'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {a.project ? `${a.project.projectKey} — ${a.project.name}` : '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editResponsibility}
                            onChange={(e) => setEditResponsibility(e.target.value)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                          />
                        ) : (
                          a.responsibility
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {isEditing ? (
                          <select
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as AllocationStatus)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                          >
                            <option value="PLANNED">PLANNED</option>
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="ON_HOLD">ON_HOLD</option>
                            <option value="COMPLETED">COMPLETED</option>
                            <option value="CANCELLED">CANCELLED</option>
                          </select>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                            {a.status}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-500">
                        {a.plannedStartDate} → {a.plannedEndDate}
                      </td>
                      <td className="py-2.5 text-right">
                        {!canEdit ? (
                          <span className="text-[11px] text-slate-400">View only</span>
                        ) : isEditing ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(a.documentId)}
                              className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDocId(null)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex gap-1.5">
                            {a.status !== 'CANCELLED' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingDocId(a.documentId);
                                    setEditResponsibility(a.responsibility);
                                    setEditStatus(a.status);
                                  }}
                                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCancel(a.documentId)}
                                  className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
