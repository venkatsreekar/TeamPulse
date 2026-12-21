'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  AllocationOverrideAuditSummary,
  AllocationStatus,
  ProjectAllocationSummary,
  ProjectSummary,
  ResourceWithAvailability,
  TeamSummary,
} from '@/types/teampulse';

interface OverAllocationDetails {
  previousTotalPercent: number;
  requestedPercent: number;
  newTotalPercent: number;
  remainingCapacityPercent: number;
  overlappingAllocations: Array<{
    projectKey?: string;
    projectName?: string;
    allocationPercent: number;
    plannedStartDate: string;
    plannedEndDate: string;
  }>;
}

export default function ManagerAllocationsView() {
  const router = useRouter();
  const [allocations, setAllocations] = useState<ProjectAllocationSummary[]>([]);
  const [resources, setResources] = useState<ResourceWithAvailability[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [audits, setAudits] = useState<AllocationOverrideAuditSummary[]>([]);
  const [currentRole, setCurrentRole] = useState<string | null>(null);
  const [currentMembershipDocId, setCurrentMembershipDocId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Allocate form
  const [resourceDocId, setResourceDocId] = useState('');
  const [projectDocId, setProjectDocId] = useState('');
  const [responsibility, setResponsibility] = useState('');
  const [allocationPercent, setAllocationPercent] = useState(50);
  const [status, setStatus] = useState<AllocationStatus>('ACTIVE');
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [plannedEndDate, setPlannedEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Override confirmation state
  const [overrideWarning, setOverrideWarning] = useState<OverAllocationDetails | null>(null);
  const [overrideReason, setOverrideReason] = useState('');

  // Inline edit state
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editPercent, setEditPercent] = useState(50);
  const [editStatus, setEditStatus] = useState<AllocationStatus>('ACTIVE');
  const [editResponsibility, setEditResponsibility] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [allocRes, resRes, projRes, audRes, teamRes, meRes] = await Promise.all([
        fetch('/api/project-allocations?pageSize=100', { cache: 'no-store' }),
        fetch('/api/resources?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
        fetch('/api/projects?pageSize=100', { cache: 'no-store' }),
        fetch('/api/project-allocations/override-audits', { cache: 'no-store' }),
        fetch('/api/teams?pageSize=100', { cache: 'no-store' }),
        fetch('/api/auth/me', { cache: 'no-store' }),
      ]);
      if (allocRes.status === 401 || resRes.status === 401 || projRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }

      const [allocJson, resJson, projJson, audJson, teamJson, meJson] = await Promise.all([
        allocRes.json().catch(() => ({})),
        resRes.json().catch(() => ({})),
        projRes.json().catch(() => ({})),
        audRes.json().catch(() => ({})),
        teamRes.json().catch(() => ({})),
        meRes.json().catch(() => ({})),
      ]);

      if (allocRes.ok) setAllocations(Array.isArray(allocJson.data) ? allocJson.data : []);
      if (resRes.ok) setResources(Array.isArray(resJson.data) ? resJson.data : []);
      if (projRes.ok) {
        const list = Array.isArray(projJson.data) ? (projJson.data as ProjectSummary[]) : [];
        setProjects(list.filter((p) => p.status !== 'ARCHIVED'));
      }
      if (audRes.ok) setAudits(Array.isArray(audJson.data) ? audJson.data : []);
      if (teamRes.ok) setTeams(Array.isArray(teamJson.data) ? teamJson.data : []);
      if (meRes.ok && meJson.user?.membership) {
        setCurrentRole(meJson.user.membership.membershipType ?? null);
        setCurrentMembershipDocId(meJson.user.membership.documentId ?? null);
      }
    } catch {
      setError('Unable to load allocations');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  async function submitAllocation(withOverride: boolean) {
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
          allocationPercent: Number(allocationPercent),
          status,
          plannedStartDate,
          plannedEndDate,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(withOverride ? { overrideCapacity: true, overrideReason: overrideReason.trim() } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409 && json.code === 'OVER_ALLOCATION_REQUIRES_OVERRIDE') {
        setOverrideWarning(json.details as OverAllocationDetails);
        return;
      }
      if (!res.ok) {
        setError(json.error || 'Failed to create allocation');
        return;
      }

      setOverrideWarning(null);
      setOverrideReason('');
      setResponsibility('');
      setNotes('');
      setFeedback('Resource allocated to project successfully.');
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
        allocationPercent: Number(editPercent),
        status: editStatus,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to update allocation');
      return;
    }
    setEditingDocId(null);
    setFeedback('Allocation updated.');
    await loadData();
  }

  async function handleCancel(docId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/project-allocations/${encodeURIComponent(docId)}/cancel`, {
      method: 'POST',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to cancel allocation');
      return;
    }
    setFeedback('Allocation cancelled (historical record preserved).');
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Project Allocations</h2>
        <p className="text-xs text-slate-500">
          Assign active Resources to projects with explicit responsibilities and overlap-aware capacity checks.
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
        onSubmit={(e) => {
          e.preventDefault();
          void submitAllocation(false);
        }}
        className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md"
      >
        <h3 className="text-base font-bold text-slate-900">Allocate Resource to Project</h3>
        {(() => {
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

          return (
            <>
              {!isOwner &&
                (selectableResources.length === 0 || selectableProjects.length === 0) && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {selectableResources.length === 0
                      ? 'No active Resources are in teams assigned to you yet. Add Resources to your team first.'
                      : 'No active Projects are assigned to you yet.'}
                  </p>
                )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <select
                  value={resourceDocId}
                  onChange={(e) => {
                    setResourceDocId(e.target.value);
                    setOverrideWarning(null);
                  }}
                  required
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select Active Resource...</option>
                  {selectableResources.map((r) => (
                    <option key={r.documentId!} value={r.documentId!}>
                      {r.displayName} (Avail: {r.availability.remainingCapacityPercent}%)
                    </option>
                  ))}
                </select>

                <select
                  value={projectDocId}
                  onChange={(e) => setProjectDocId(e.target.value)}
                  required
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select Project...</option>
                  {selectableProjects.map((p) => (
                    <option key={p.documentId} value={p.documentId}>
                      {p.projectKey} — {p.name}
                    </option>
                  ))}
                </select>

          <input
            type="text"
            value={responsibility}
            onChange={(e) => setResponsibility(e.target.value)}
            placeholder="Enter responsibility"
            required
            minLength={2}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />

          <input
            type="number"
            min={1}
            max={100}
            value={allocationPercent}
            onChange={(e) => {
              setAllocationPercent(Number(e.target.value));
              setOverrideWarning(null);
            }}
            required
            placeholder="Enter allocation %"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as AllocationStatus)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="PLANNED">PLANNED</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="ON_HOLD">ON_HOLD</option>
          </select>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-600">Notes (optional)</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Enter notes (optional)"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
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
        </div>
            </>
          );
        })()}

        {overrideWarning && (
          <div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <p className="font-bold">
              Over-Allocation Warning: Existing overlapping load is{' '}
              {overrideWarning.previousTotalPercent}%. Adding {overrideWarning.requestedPercent}%
              brings total to {overrideWarning.newTotalPercent}% (exceeds 100%).
            </p>
            <ul className="list-disc pl-5">
              {overrideWarning.overlappingAllocations.map((ov, idx) => (
                <li key={idx}>
                  {ov.projectKey} ({ov.projectName}): {ov.allocationPercent}% ({ov.plannedStartDate}{' '}
                  → {ov.plannedEndDate})
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Enter required override reason..."
                className="flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={submitting || overrideReason.trim().length < 3}
                onClick={() => submitAllocation(true)}
                className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
              >
                Confirm Override & Allocate
              </button>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {submitting ? 'Checking Capacity...' : 'Allocate Resource'}
        </button>
      </form>

      <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <h3 className="text-base font-bold text-slate-900">
          All Company Allocations ({allocations.length})
        </h3>
        {loading ? (
          <p className="mt-3 text-sm text-slate-500">Loading allocations...</p>
        ) : allocations.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No allocations yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">Resource</th>
                  <th className="py-2 pr-3">Project</th>
                  <th className="py-2 pr-3">Responsibility</th>
                  <th className="py-2 pr-3">%</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Dates</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allocations.map((a) => {
                  const isEditing = editingDocId === a.documentId;
                  return (
                    <tr key={a.documentId}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {a.resourceMembership?.displayName ?? '—'}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-blue-700">
                        {a.project ? `${a.project.projectKey} — ${a.project.name}` : '—'}
                      </td>
                      <td className="py-2.5 pr-3">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editResponsibility}
                            onChange={(e) => setEditResponsibility(e.target.value)}
                            className="w-36 rounded-lg border border-slate-300 px-2 py-1"
                          />
                        ) : (
                          a.responsibility
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-bold">
                        {isEditing ? (
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={editPercent}
                            onChange={(e) => setEditPercent(Number(e.target.value))}
                            className="w-16 rounded-lg border border-slate-300 px-2 py-1"
                          />
                        ) : (
                          `${a.allocationPercent}%`
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {isEditing ? (
                          <select
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value as AllocationStatus)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          >
                            <option value="PLANNED">PLANNED</option>
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="ON_HOLD">ON_HOLD</option>
                            <option value="COMPLETED">COMPLETED</option>
                            <option value="CANCELLED">CANCELLED</option>
                          </select>
                        ) : (
                          a.status
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {a.plannedStartDate} → {a.plannedEndDate}
                      </td>
                      <td className="py-2.5 text-right space-x-1.5">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(a.documentId)}
                              className="rounded-lg bg-blue-600 px-2.5 py-1 font-semibold text-white"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDocId(null)}
                              className="rounded-lg border border-slate-200 px-2 py-1"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDocId(a.documentId);
                                setEditPercent(a.allocationPercent);
                                setEditStatus(a.status);
                                setEditResponsibility(a.responsibility);
                              }}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Edit
                            </button>
                            {a.status !== 'CANCELLED' && a.status !== 'COMPLETED' && (
                              <button
                                type="button"
                                onClick={() => handleCancel(a.documentId)}
                                className="rounded-lg border border-rose-200 px-2.5 py-1 font-medium text-rose-600 hover:bg-rose-50"
                              >
                                Cancel
                              </button>
                            )}
                          </>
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

      {audits.length > 0 && (
        <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
          <h3 className="text-base font-bold text-slate-900">
            Recent Over-Allocation Override Audits ({audits.length})
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            {audits.slice(0, 10).map((aud) => (
              <div key={aud.documentId} className="rounded-2xl bg-slate-50 p-3">
                <p className="font-semibold text-slate-900">
                  {aud.resource?.displayName} on {aud.project?.projectKey}:{' '}
                  {aud.previousTotalPercent}% → {aud.newTotalPercent}%
                </p>
                <p className="mt-0.5 text-slate-700">Reason: {aud.overrideReason}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Approved by {aud.manager?.displayName} •{' '}
                  {new Date(aud.overriddenAt).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
