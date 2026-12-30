'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  AllocationStatus,
  ProjectAllocationSummary,
  ProjectIssueSummary,
  ProjectPriority,
  ProjectStatus,
  ProjectSummary,
  ResourceWithAvailability,
} from '@/types/teampulse';
import { formatTimestamp } from '@/lib/format';
import { RoleIconBadge } from './Badges';
import ProjectKtResourcesSection from './ProjectKtResourcesSection';

interface ProjectTrackingPayload {
  asOfDate: string;
  resourceUpdateStatuses: Array<{
    resourceMembership: { documentId: string | null; displayName: string } | null;
    allocationStatus: string;
    todayDailyUpdate: {
      documentId: string;
      updateDate: string;
      status: string;
      completedWork: string;
      plannedWork: string;
      issuesOrAssistanceNeeded: string | null;
      updatedAt: string | null;
    } | null;
  }>;
  todayDailyUpdates: Array<{
    documentId: string;
    updateDate: string;
    status: string;
    completedWork: string;
    plannedWork: string;
    issuesOrAssistanceNeeded: string | null;
    updatedAt: string | null;
    resourceMembership: { documentId: string | null; displayName: string } | null;
  }>;
  recentDailyUpdates: Array<{
    documentId: string;
    updateDate: string;
    status: string;
    completedWork: string;
    plannedWork: string;
    updatedAt: string | null;
    resourceMembership: { documentId: string | null; displayName: string } | null;
  }>;
  projectIssues: ProjectIssueSummary[];
  issueSummary: {
    totalIssues: number;
    unresolvedCount: number;
    openCount: number;
    acknowledgedCount: number;
    inProgressCount: number;
    resolvedCount: number;
    closedCount: number;
    criticalCount: number;
  };
  recentActivity: Array<{
    id: string;
    type: string;
    timestamp: string;
    actorName: string;
    summary: string;
    href: string;
  }>;
}

const STATUS_BADGE: Record<string, string> = {
  PLANNING: 'bg-sky-50 text-sky-700 border-sky-200',
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ON_HOLD: 'bg-amber-50 text-amber-800 border-amber-200',
  COMPLETED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  ARCHIVED: 'bg-slate-100 text-slate-600 border-slate-200',
};

const PRIORITY_BADGE: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-700',
  MEDIUM: 'bg-blue-50 text-blue-700',
  HIGH: 'bg-amber-100 text-amber-800',
  CRITICAL: 'bg-rose-100 text-rose-700',
};

export default function ManagerProjectDetailView({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [allocations, setAllocations] = useState<ProjectAllocationSummary[]>([]);
  const [allAllocations, setAllAllocations] = useState<ProjectAllocationSummary[]>([]);
  const [resources, setResources] = useState<ResourceWithAvailability[]>([]);
  const [tracking, setTracking] = useState<ProjectTrackingPayload | null>(null);

  // Edit project form
  const [showEditForm, setShowEditForm] = useState(false);
  const [name, setName] = useState('');
  const [projectKey, setProjectKey] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('PLANNING');
  const [priority, setPriority] = useState<ProjectPriority>('MEDIUM');
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [targetEndDate, setTargetEndDate] = useState('');
  const [actualStartDate, setActualStartDate] = useState('');
  const [actualEndDate, setActualEndDate] = useState('');

  // Inline assign Resource form
  const [showAssignForm, setShowAssignForm] = useState(false);
  const [assignResourceId, setAssignResourceId] = useState('');
  const [responsibility, setResponsibility] = useState('');
  const [assignStatus, setAssignStatus] = useState<AllocationStatus>('ACTIVE');
  const [assignStart, setAssignStart] = useState('');
  const [assignEnd, setAssignEnd] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const [workloadFilter, setWorkloadFilter] = useState<'ALL' | 'FREE' | 'FREE_NOW' | 'ONE' | 'BUSY'>('ALL');
  const [memberSearch, setMemberSearch] = useState('');

  // Inline edit allocation state
  const [editingAllocId, setEditingAllocId] = useState<string | null>(null);
  const [editResp, setEditResp] = useState('');
  const [editStatus, setEditStatus] = useState<AllocationStatus>('ACTIVE');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [projRes, allocRes, allAllocRes, resRes, trackRes] = await Promise.all([
        fetch(`/api/projects/${encodeURIComponent(documentId)}`, { cache: 'no-store' }),
        fetch(`/api/project-allocations?projectDocumentId=${encodeURIComponent(documentId)}&pageSize=100`, {
          cache: 'no-store',
        }),
        fetch('/api/project-allocations?pageSize=200', { cache: 'no-store' }),
        fetch('/api/resources?status=ACTIVE&pageSize=100', { cache: 'no-store' }),
        fetch(`/api/projects/${encodeURIComponent(documentId)}/tracking`, { cache: 'no-store' }),
      ]);

      if (projRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }

      const [projJson, allocJson, allAllocJson, resJson, trackJson] = await Promise.all([
        projRes.json().catch(() => ({})),
        allocRes.json().catch(() => ({})),
        allAllocRes.json().catch(() => ({})),
        resRes.json().catch(() => ({})),
        trackRes.json().catch(() => ({})),
      ]);

      if (!projRes.ok || !projJson.data) {
        setError(projJson.error || 'Project not found');
        return;
      }

      const p = projJson.data as ProjectSummary;
      setProject(p);
      setName(p.name);
      setProjectKey(p.projectKey);
      setDescription(p.description ?? '');
      setStatus(p.status);
      setPriority(p.priority);
      setPlannedStartDate(p.plannedStartDate ?? '');
      setTargetEndDate(p.targetEndDate ?? '');
      setActualStartDate(p.actualStartDate ?? '');
      setActualEndDate(p.actualEndDate ?? '');

      if (allocRes.ok) {
        setAllocations(Array.isArray(allocJson.data) ? allocJson.data : []);
      }
      if (allAllocRes.ok) {
        setAllAllocations(Array.isArray(allAllocJson.data) ? allAllocJson.data : []);
      }
      if (resRes.ok) {
        setResources(Array.isArray(resJson.data) ? resJson.data : []);
      }
      if (trackRes.ok && trackJson.data) {
        setTracking(trackJson.data as ProjectTrackingPayload);
      }
    } catch {
      setError('Unable to load project details');
    } finally {
      setLoading(false);
    }
  }, [documentId, router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  async function handleSaveProject(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(documentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          projectKey: projectKey.trim().toUpperCase(),
          description: description.trim() || null,
          status,
          priority,
          plannedStartDate: plannedStartDate || null,
          targetEndDate: targetEndDate || null,
          actualStartDate: actualStartDate || null,
          actualEndDate: actualEndDate || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update project');
        return;
      }
      setShowEditForm(false);
      setFeedback('Project updated.');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleArchiveProject() {
    if (saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(documentId)}/archive`, {
        method: 'POST',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to archive project');
        return;
      }
      setFeedback('Project archived.');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignResource(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/project-allocations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resourceDocumentId: assignResourceId,
          projectDocumentId: documentId,
          responsibility: responsibility.trim(),
          status: assignStatus,
          plannedStartDate: assignStart,
          plannedEndDate: assignEnd,
          ...(assignNotes.trim() ? { notes: assignNotes.trim() } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to assign resource');
        return;
      }
      setAssignResourceId('');
      setResponsibility('');
      setAssignStart('');
      setAssignEnd('');
      setAssignNotes('');
      setShowAssignForm(false);
      setFeedback('Resource assigned to project.');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAllocation(allocDocId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/project-allocations/${encodeURIComponent(allocDocId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        responsibility: editResp.trim(),
        status: editStatus,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to update assignment');
      return;
    }
    setEditingAllocId(null);
    setFeedback('Assignment updated.');
    await loadData();
  }

  async function handleCancelAllocation(allocDocId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/project-allocations/${encodeURIComponent(allocDocId)}/cancel`, {
      method: 'POST',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to cancel assignment');
      return;
    }
    setFeedback('Assignment cancelled (history preserved).');
    await loadData();
  }

  if (loading) {
    return <div className="rounded-3xl bg-white p-6 text-sm text-slate-500">Loading project...</div>;
  }

  if (!project) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || 'Project not found'}
        </div>
        <Link href="/manager/projects" className="text-xs font-semibold text-indigo-600 hover:underline">
          ← Back to Projects
        </Link>
      </div>
    );
  }

  const currentAllocs = allocations.filter(
    (a) => a.status === 'ACTIVE' || a.status === 'PLANNED' || a.status === 'ON_HOLD'
  );
  const historicalAllocs = allocations.filter(
    (a) => a.status === 'COMPLETED' || a.status === 'CANCELLED'
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/manager/projects" className="text-xs font-semibold text-indigo-600 hover:underline">
          ← Back to Projects
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAssignForm((v) => !v)}
            className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            {showAssignForm ? 'Close Assign Form' : '+ Assign Resource'}
          </button>
          <button
            type="button"
            onClick={() => setShowEditForm((v) => !v)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {showEditForm ? 'Close Settings' : 'Edit Project'}
          </button>
          {project.status !== 'ARCHIVED' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleArchiveProject()}
              className="rounded-xl border border-rose-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60"
            >
              Archive
            </button>
          )}
        </div>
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

      {/* 1. Project Overview */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
            {project.projectKey}
          </span>
          <h1 className="text-2xl font-bold text-slate-900">{project.name}</h1>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              STATUS_BADGE[project.status] ?? STATUS_BADGE.PLANNING
            }`}
          >
            {project.status}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              PRIORITY_BADGE[project.priority] ?? PRIORITY_BADGE.MEDIUM
            }`}
          >
            {project.priority}
          </span>
        </div>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          {project.description || 'No project description provided.'}
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div className="rounded-2xl bg-slate-50 p-3">
            <dt className="font-medium text-slate-500">Planned Start</dt>
            <dd className="mt-1 font-semibold text-slate-900">{project.plannedStartDate || 'Not set'}</dd>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3">
            <dt className="font-medium text-slate-500">Target End</dt>
            <dd className="mt-1 font-semibold text-slate-900">{project.targetEndDate || 'Not set'}</dd>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3">
            <dt className="font-medium text-slate-500">Actual Start</dt>
            <dd className="mt-1 font-semibold text-slate-900">{project.actualStartDate || 'Not recorded'}</dd>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3">
            <dt className="font-medium text-slate-500">Actual Completion</dt>
            <dd className="mt-1 font-semibold text-slate-900">{project.actualEndDate || 'Not recorded'}</dd>
          </div>
        </dl>
      </section>

      {/* Edit Project Form */}
      {showEditForm && (
        <form onSubmit={handleSaveProject} className="space-y-4 rounded-3xl border border-indigo-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Edit Project Settings</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Project name"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="text"
              required
              value={projectKey}
              onChange={(e) => setProjectKey(e.target.value.toUpperCase())}
              placeholder="KEY"
              className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm uppercase"
            />
          </div>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Project description"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ProjectStatus)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="PLANNING">PLANNING</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="ON_HOLD">ON_HOLD</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as ProjectPriority)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
            <input
              type="date"
              value={plannedStartDate}
              onChange={(e) => setPlannedStartDate(e.target.value)}
              aria-label="Planned Start Date"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={targetEndDate}
              onChange={(e) => setTargetEndDate(e.target.value)}
              aria-label="Target End Date"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={actualStartDate}
              onChange={(e) => setActualStartDate(e.target.value)}
              aria-label="Actual Start Date"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={actualEndDate}
              onChange={(e) => setActualEndDate(e.target.value)}
              aria-label="Actual End Date"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      )}

      {/* Inline Assign Resource Form */}
      {showAssignForm && (() => {
        const workloadByResource = new Map<string, ProjectAllocationSummary[]>();
        for (const a of allAllocations) {
          const rid = a.resourceMembership?.documentId;
          if (!rid) continue;
          if (a.status !== 'ACTIVE' && a.status !== 'PLANNED') continue;
          const list = workloadByResource.get(rid) ?? [];
          list.push(a);
          workloadByResource.set(rid, list);
        }

        const sortedResources = [...resources].sort((a, b) => {
          const ac = (workloadByResource.get(a.documentId || '') ?? []).filter((x) => x.status === 'ACTIVE').length;
          const bc = (workloadByResource.get(b.documentId || '') ?? []).filter((x) => x.status === 'ACTIVE').length;
          if (ac !== bc) return ac - bc;
          return String(a.displayName || '').localeCompare(String(b.displayName || ''));
        });

        const selectedWorkload = assignResourceId
          ? workloadByResource.get(assignResourceId) ?? []
          : [];
        const selectedActiveCount = selectedWorkload.filter((x) => x.status === 'ACTIVE').length;

        const getBucket = (rid: string): 'FREE' | 'FREE_NOW' | 'ONE' | 'BUSY' => {
          const items = workloadByResource.get(rid) ?? [];
          const ac = items.filter((x) => x.status === 'ACTIVE').length;
          const pc = items.filter((x) => x.status === 'PLANNED').length;
          if (ac >= 2) return 'BUSY';
          if (ac === 1) return 'ONE';
          if (pc > 0) return 'FREE_NOW';
          return 'FREE';
        };

        const bucketCounts = {
          ALL: sortedResources.length,
          FREE: sortedResources.filter((r) => getBucket(r.documentId || '') === 'FREE').length,
          FREE_NOW: sortedResources.filter((r) => getBucket(r.documentId || '') === 'FREE_NOW').length,
          ONE: sortedResources.filter((r) => getBucket(r.documentId || '') === 'ONE').length,
          BUSY: sortedResources.filter((r) => getBucket(r.documentId || '') === 'BUSY').length,
        };

        const query = memberSearch.trim().toLowerCase();
        const visibleResources = sortedResources.filter((r) => {
          const rid = r.documentId || '';
          if (workloadFilter !== 'ALL' && getBucket(rid) !== workloadFilter) return false;
          if (query && !String(r.displayName || '').toLowerCase().includes(query)) return false;
          return true;
        });

        return (
        <form onSubmit={handleAssignResource} className="space-y-4 rounded-3xl border border-indigo-200 bg-white p-6 shadow-sm">
          <div>
            <h2 className="text-base font-bold text-slate-900">Assign Resource to {project.name}</h2>
            <p className="text-xs text-slate-500">
              Filter by availability or search by name so you can pick a free team member fast.
            </p>
          </div>
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['ALL', `All (${bucketCounts.ALL})`, 'bg-slate-900 text-white border-slate-900', 'bg-white text-slate-700 border-slate-200'],
                    ['FREE', `Free (${bucketCounts.FREE})`, 'bg-emerald-600 text-white border-emerald-600', 'bg-emerald-50 text-emerald-800 border-emerald-200'],
                    ['FREE_NOW', `Free Now (${bucketCounts.FREE_NOW})`, 'bg-sky-600 text-white border-sky-600', 'bg-sky-50 text-sky-800 border-sky-200'],
                    ['ONE', `On 1 Project (${bucketCounts.ONE})`, 'bg-amber-500 text-white border-amber-500', 'bg-amber-50 text-amber-800 border-amber-200'],
                    ['BUSY', `Busy 2+ (${bucketCounts.BUSY})`, 'bg-rose-600 text-white border-rose-600', 'bg-rose-50 text-rose-800 border-rose-200'],
                  ] as const
                ).map(([key, label, activeCls, idleCls]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setWorkloadFilter(key)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                      workloadFilter === key ? activeCls : idleCls
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search name..."
                className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs sm:w-48"
              />
            </div>

            <div className="grid max-h-56 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {visibleResources.length === 0 ? (
                <p className="col-span-full rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                  No team members match this filter.
                </p>
              ) : (
                visibleResources.map((r) => {
                  const rid = r.documentId || '';
                  const items = workloadByResource.get(rid) ?? [];
                  const activeItems = items.filter((x) => x.status === 'ACTIVE');
                  const plannedItems = items.filter((x) => x.status === 'PLANNED');
                  const selected = assignResourceId === rid;

                  let dotCls = 'bg-emerald-500';
                  let badgeCls = 'bg-emerald-100 text-emerald-800';
                  let badgeText = 'FREE';
                  let cardCls = 'border-emerald-200/80 bg-emerald-50/40 hover:border-emerald-400';

                  if (activeItems.length >= 2) {
                    dotCls = 'bg-rose-500';
                    badgeCls = 'bg-rose-100 text-rose-800';
                    badgeText = `BUSY (${activeItems.length})`;
                    cardCls = 'border-rose-200/80 bg-rose-50/40 hover:border-rose-400';
                  } else if (activeItems.length === 1) {
                    dotCls = 'bg-amber-500';
                    badgeCls = 'bg-amber-100 text-amber-800';
                    badgeText = 'ON 1 PROJECT';
                    cardCls = 'border-amber-200/80 bg-amber-50/40 hover:border-amber-400';
                  } else if (plannedItems.length > 0) {
                    dotCls = 'bg-sky-500';
                    badgeCls = 'bg-sky-100 text-sky-800';
                    badgeText = 'FREE NOW';
                    cardCls = 'border-sky-200/80 bg-sky-50/40 hover:border-sky-400';
                  }

                  return (
                    <button
                      key={rid}
                      type="button"
                      onClick={() => setAssignResourceId(rid)}
                      className={`rounded-2xl border p-3 text-left transition ${cardCls} ${
                        selected ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 truncate text-sm font-bold text-slate-900">
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotCls}`} />
                          <span className="truncate">{r.displayName}</span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                          {badgeText}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {activeItems.length === 0 && plannedItems.length === 0 ? (
                          <span className="text-[11px] font-medium text-emerald-700">
                            Ready to assign
                          </span>
                        ) : (
                          <>
                            {activeItems.map((x) => (
                              <span
                                key={x.documentId}
                                className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 ring-1 ring-slate-200"
                              >
                                {x.project?.projectKey || x.project?.name}
                              </span>
                            ))}
                            {plannedItems.map((x) => (
                              <span
                                key={x.documentId}
                                className="rounded-md bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-sky-700 ring-1 ring-sky-200"
                              >
                                {x.project?.projectKey || x.project?.name} (planned)
                              </span>
                            ))}
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input
              type="text"
              required
              minLength={2}
              value={responsibility}
              onChange={(e) => setResponsibility(e.target.value)}
              placeholder="Responsibility (e.g. Backend Engineer)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <select
              value={assignStatus}
              onChange={(e) => setAssignStatus(e.target.value as AllocationStatus)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="PLANNED">PLANNED</option>
              <option value="ON_HOLD">ON_HOLD</option>
            </select>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Start Date</span>
              <input
                type="date"
                required
                value={assignStart}
                onChange={(e) => setAssignStart(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">End Date</span>
              <input
                type="date"
                required
                value={assignEnd}
                onChange={(e) => setAssignEnd(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Notes (optional)</span>
              <input
                type="text"
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                placeholder="Assignment notes"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
          </div>

          {assignResourceId && (
            <div
              className={`rounded-2xl border p-3.5 text-xs ${
                selectedActiveCount === 0
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              {selectedWorkload.length === 0 ? (
                <p>
                  <strong>Available:</strong> Not currently assigned to any active or planned project.
                </p>
              ) : (
                <div>
                  <p className="font-bold">
                    {selectedActiveCount === 0
                      ? 'Free right now (has upcoming planned work):'
                      : `Currently working on ${selectedActiveCount} active project${selectedActiveCount === 1 ? '' : 's'}:`}
                  </p>
                  <ul className="mt-1.5 space-y-1">
                    {selectedWorkload.map((w) => (
                      <li key={w.documentId} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong className="font-mono">{w.project?.projectKey}</strong>{' '}
                          {w.project?.name} — {w.responsibility}
                        </span>
                        <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold ring-1 ring-slate-200">
                          {w.status} • {w.plannedStartDate} → {w.plannedEndDate}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !assignResourceId}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? 'Assigning...' : assignResourceId ? 'Assign Resource' : 'Pick a Team Member Above'}
          </button>
        </form>
        );
      })()}

      {/* 2. Assigned Resources */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">
          Assigned Resources ({currentAllocs.length})
        </h2>
        {currentAllocs.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No Resources assigned to this project yet. Click <strong>+ Assign Resource</strong> to add someone.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {currentAllocs.map((a) => (
              <div key={a.documentId} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link
                      href={
                        a.resourceMembership?.documentId
                          ? `/manager/resources/${a.resourceMembership.documentId}`
                          : '/manager/resources'
                      }
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 hover:text-indigo-600"
                    >
                      <RoleIconBadge membershipType="RESOURCE" size="xs" />
                      <span>{a.resourceMembership?.displayName || 'Resource'}</span>
                    </Link>
                    <p className="text-[11px] text-slate-500">{a.resourceMembership?.user?.email}</p>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                    {a.status}
                  </span>
                </div>

                {editingAllocId === a.documentId ? (
                  <div className="mt-3 space-y-2">
                    <input
                      type="text"
                      value={editResp}
                      onChange={(e) => setEditResp(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as AllocationStatus)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="PLANNED">PLANNED</option>
                      <option value="ON_HOLD">ON_HOLD</option>
                      <option value="COMPLETED">COMPLETED</option>
                    </select>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveAllocation(a.documentId)}
                        className="rounded-lg bg-indigo-600 px-3 py-1 font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingAllocId(null)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-2 text-slate-700">
                      <strong>Responsibility:</strong> {a.responsibility}
                    </p>
                    <p className="mt-1 text-slate-500">
                      Planned: {a.plannedStartDate} → {a.plannedEndDate}
                    </p>
                    {(a.actualStartDate || a.actualEndDate) && (
                      <p className="mt-0.5 text-slate-500">
                        Actual: {a.actualStartDate || '—'} → {a.actualEndDate || '—'}
                      </p>
                    )}
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAllocId(a.documentId);
                          setEditResp(a.responsibility);
                          setEditStatus(a.status);
                        }}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCancelAllocation(a.documentId)}
                        className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 font-semibold text-rose-600 hover:bg-rose-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Historical Assignments */}
      {historicalAllocs.length > 0 && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            Assignment History ({historicalAllocs.length})
          </h2>
          <div className="mt-3 space-y-2 text-xs">
            {historicalAllocs.map((a) => (
              <div
                key={a.documentId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5"
              >
                <span className="font-semibold text-slate-800">
                  {a.resourceMembership?.displayName || 'Resource'} ({a.responsibility})
                </span>
                <span className="text-slate-500">
                  {a.status} • {a.plannedStartDate} → {a.plannedEndDate}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* C. Today's Resource Updates */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Today&apos;s Resource Updates ({tracking?.asOfDate || 'Today'})
            </h2>
            <p className="text-xs text-slate-500">
              Actual project-specific Daily Updates submitted for this project today.
            </p>
          </div>
          <Link
            href={`/manager/daily-updates?project=${encodeURIComponent(documentId)}`}
            className="text-xs font-semibold text-indigo-600 hover:underline"
          >
            All Daily Updates →
          </Link>
        </div>
        {!tracking || tracking.resourceUpdateStatuses.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            No Resources are currently assigned to this project.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {tracking.resourceUpdateStatuses.map((resourceStatus) => {
              const u = resourceStatus.todayDailyUpdate;
              const resourceKey = resourceStatus.resourceMembership?.documentId || resourceStatus.resourceMembership?.displayName;
              return (
              <div key={resourceKey} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {resourceStatus.resourceMembership?.displayName || 'Resource'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${
                      u ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'
                    }`}>
                      {u ? u.status : 'NOT PROVIDED YET'}
                    </span>
                    {u && <span className="text-[11px] text-slate-500">{formatTimestamp(u.updatedAt)}</span>}
                  </div>
                </div>
                {u ? (
                  <>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-xl bg-white p-2.5">
                        <p className="font-semibold text-slate-500">Completed Today</p>
                        <p className="mt-0.5 whitespace-pre-wrap text-slate-800">{u.completedWork}</p>
                      </div>
                      <div className="rounded-xl bg-white p-2.5">
                        <p className="font-semibold text-slate-500">Planned Work</p>
                        <p className="mt-0.5 whitespace-pre-wrap text-slate-800">{u.plannedWork}</p>
                      </div>
                    </div>
                    {u.issuesOrAssistanceNeeded && (
                      <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2 text-amber-900">
                        <strong>Assistance needed:</strong> {u.issuesOrAssistanceNeeded}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="mt-2 text-slate-500">
                    This Resource has not provided a project update for today.
                  </p>
                )}
              </div>
              );
            })}
          </div>
        )}

        <div className="mt-6 border-t border-slate-200 pt-4">
          <h3 className="text-sm font-bold text-slate-900">Past Project Updates</h3>
          {!tracking || tracking.recentDailyUpdates.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No past project updates have been provided yet.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {tracking.recentDailyUpdates.map((u) => (
                <div key={u.documentId} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {u.resourceMembership?.displayName || 'Resource'} · {u.updateDate}
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 font-bold text-slate-600 ring-1 ring-slate-200">
                      {u.status}
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-slate-600">{u.completedWork}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* D. Project Issues */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Project Issues ({tracking?.issueSummary.totalIssues ?? 0})
            </h2>
            {tracking && (
              <p className="text-xs text-slate-500">
                Open: {tracking.issueSummary.openCount} • Acknowledged:{' '}
                {tracking.issueSummary.acknowledgedCount} • In Progress:{' '}
                {tracking.issueSummary.inProgressCount} • Resolved:{' '}
                {tracking.issueSummary.resolvedCount} • Closed:{' '}
                {tracking.issueSummary.closedCount}
              </p>
            )}
          </div>
          <Link
            href={`/manager/issues?project=${encodeURIComponent(documentId)}`}
            className="text-xs font-semibold text-indigo-600 hover:underline"
          >
            View All Issues →
          </Link>
        </div>
        {!tracking || tracking.projectIssues.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No issues reported for this project yet.</p>
        ) : (
          <div className="mt-4 space-y-2.5">
            {tracking.projectIssues.map((iss) => (
              <Link
                key={iss.documentId}
                href={`/manager/issues/${iss.documentId}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs transition hover:border-indigo-300"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">{iss.title}</p>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">{iss.description}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {iss.reportedBy?.displayName || 'Resource'} • {iss.category.replace(/_/g, ' ')} •{' '}
                    {iss.commentsCount} comments • {formatTimestamp(iss.createdAt)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
                    {iss.severity}
                  </span>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                    {iss.status}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* E. Recent Project Activity */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Recent Project Activity</h2>
        {!tracking || tracking.recentActivity.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No recent updates or issue activity yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-xs">
            {tracking.recentActivity.map((act) => (
              <li key={act.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <Link href={act.href} className="text-slate-700 hover:text-indigo-600">
                  <strong className="text-slate-900">{act.actorName}</strong> — {act.summary}
                </Link>
                <span className="text-[11px] text-slate-400">{formatTimestamp(act.timestamp)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* F. Project-Specific KT Resources (Documents & Videos) */}
      <ProjectKtResourcesSection
        projectDocumentId={project.documentId}
        projectName={project.name}
        canManage={true}
      />
    </div>
  );
}
