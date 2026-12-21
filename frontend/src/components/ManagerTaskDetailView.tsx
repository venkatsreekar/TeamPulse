'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  DependencyCategory,
  DependencyRelationshipType,
  DependencyStatus,
  DependencySummary,
  ProjectAllocationSummary,
  ProjectTaskSummary,
  V2TaskPriority,
  V2TaskStatus,
} from '@/types/teampulse';
import { TaskScheduleBadge } from './TaskScheduleBadge';
import TaskIssuesPanel from './TaskIssuesPanel';

export default function ManagerTaskDetailView({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [task, setTask] = useState<ProjectTaskSummary | null>(null);
  const [projectTasks, setProjectTasks] = useState<ProjectTaskSummary[]>([]);
  const [projectAllocations, setProjectAllocations] = useState<ProjectAllocationSummary[]>([]);
  const [dependencies, setDependencies] = useState<DependencySummary[]>([]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<V2TaskStatus>('TODO');
  const [priority, setPriority] = useState<V2TaskPriority>('MEDIUM');

  // Assign Resource
  const [assignResourceDocId, setAssignResourceDocId] = useState('');

  // Add Dependency
  const [depCategory, setDepCategory] = useState<DependencyCategory>('INTERNAL_TASK');
  const [depRelType, setDepRelType] = useState<DependencyRelationshipType>('FINISH_TO_START');
  const [depPredecessorDocId, setDepPredecessorDocId] = useState('');
  const [depExternalTitle, setDepExternalTitle] = useState('');
  const [depExternalOwner, setDepExternalOwner] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const taskRes = await fetch(`/api/project-tasks/${encodeURIComponent(documentId)}`, {
        cache: 'no-store',
      });
      if (taskRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }
      const taskJson = await taskRes.json().catch(() => ({}));
      if (!taskRes.ok || !taskJson.data) {
        setError(taskJson.error || 'Task not found');
        return;
      }
      const t = taskJson.data as ProjectTaskSummary;
      setTask(t);
      setTitle(t.title);
      setDescription(t.description ?? '');
      setStatus(t.status);
      setPriority(t.priority);

      if (t.project?.documentId) {
        const [allTasksRes, allocsRes, depsRes] = await Promise.all([
          fetch(`/api/project-tasks?projectDocumentId=${t.project.documentId}&pageSize=100`, {
            cache: 'no-store',
          }),
          fetch(
            `/api/project-allocations?projectDocumentId=${t.project.documentId}&status=ACTIVE&pageSize=100`,
            { cache: 'no-store' }
          ),
          fetch(`/api/dependencies?dependentTaskDocumentId=${t.documentId}&pageSize=100`, {
            cache: 'no-store',
          }),
        ]);
        const [allTasksJson, allocsJson, depsJson] = await Promise.all([
          allTasksRes.json().catch(() => ({})),
          allocsRes.json().catch(() => ({})),
          depsRes.json().catch(() => ({})),
        ]);
        if (allTasksRes.ok) setProjectTasks(Array.isArray(allTasksJson.data) ? allTasksJson.data : []);
        if (allocsRes.ok)
          setProjectAllocations(Array.isArray(allocsJson.data) ? allocsJson.data : []);
        if (depsRes.ok) setDependencies(Array.isArray(depsJson.data) ? depsJson.data : []);
      }
    } catch {
      setError('Unable to load task details');
    } finally {
      setLoading(false);
    }
  }, [documentId, router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  async function handleSaveTask(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/project-tasks/${encodeURIComponent(documentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          status,
          priority,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update task');
        return;
      }
      setFeedback('Task updated.');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignResource(e: React.FormEvent) {
    e.preventDefault();
    if (!assignResourceDocId || saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/task-assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskDocumentId: documentId,
          resourceDocumentId: assignResourceDocId,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to assign resource');
        return;
      }
      setAssignResourceDocId('');
      setFeedback('Resource assigned to task.');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveAssignment(assignDocId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/task-assignments/${encodeURIComponent(assignDocId)}/remove`,
      { method: 'POST' }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to remove assignment');
      return;
    }
    setFeedback('Assignment removed (history preserved).');
    await loadData();
  }

  async function handleCreateDependency(e: React.FormEvent) {
    e.preventDefault();
    if (!task?.project?.documentId || saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/dependencies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectDocumentId: task.project.documentId,
          dependentTaskDocumentId: task.documentId,
          category: depCategory,
          ...(depCategory === 'EXTERNAL'
            ? {
                externalTitle: depExternalTitle.trim(),
                ...(depExternalOwner.trim() ? { externalOwner: depExternalOwner.trim() } : {}),
                relationshipType: depRelType,
              }
            : {
                predecessorTaskDocumentId: depPredecessorDocId,
                relationshipType: depRelType,
              }),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to create dependency');
        return;
      }
      setDepExternalTitle('');
      setDepExternalOwner('');
      setDepPredecessorDocId('');
      setFeedback('Dependency added.');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  async function handleDepStatusChange(depDocId: string, nextStatus: DependencyStatus) {
    setError(null);
    const res = await fetch(`/api/dependencies/${encodeURIComponent(depDocId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to update dependency');
      return;
    }
    await loadData();
  }

  if (loading) {
    return <div className="rounded-3xl bg-white/80 p-6 text-sm text-slate-500">Loading task...</div>;
  }

  if (!task) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || 'Task not found'}
        </div>
        <Link href="/manager/tasks" className="text-xs font-semibold text-blue-600 hover:underline">
          ← Back to Tasks
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link href="/manager/tasks" className="inline-block text-xs font-semibold text-blue-600 hover:underline">
        ← Back to Tasks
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

      <form
        onSubmit={handleSaveTask}
        className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            {task.project?.projectKey} — {task.title}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <TaskScheduleBadge state={task.scheduleState} label={task.scheduleStateLabel} />
            {task.plannedDueDate && (
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                Due: {task.plannedDueDate}
              </span>
            )}
            {task.team && (
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                Team: {task.team.name}
              </span>
            )}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm sm:col-span-2"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as V2TaskStatus)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="TODO">TODO</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="BLOCKED">BLOCKED</option>
            <option value="IN_REVIEW">IN_REVIEW</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as V2TaskPriority)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
        </div>

        <div>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            placeholder="Description"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          Save Task
        </button>
      </form>

      {/* Resource Assignments */}
      <section className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <h3 className="text-base font-bold text-slate-900">
          Assigned Resources ({task.assignments.filter((a) => a.status === 'ACTIVE').length})
        </h3>
        <form onSubmit={handleAssignResource} className="flex flex-wrap gap-3">
          <select
            value={assignResourceDocId}
            onChange={(e) => setAssignResourceDocId(e.target.value)}
            required
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="">Select Allocated Resource...</option>
            {projectAllocations.map((a) => (
              <option key={a.documentId} value={a.resourceMembership?.documentId ?? ''}>
                {a.resourceMembership?.displayName} ({a.responsibility})
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Assign Resource
          </button>
        </form>

        <div className="space-y-2 text-xs">
          {task.assignments.map((a) => (
            <div
              key={a.documentId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-4 py-2.5"
            >
              <div>
                <span className="font-semibold text-slate-900">
                  {a.resourceMembership?.displayName}
                </span>{' '}
                <span className="text-slate-500">• {a.status}</span>
                {a.isCurrentFocus && (
                  <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    CURRENT FOCUS
                  </span>
                )}
              </div>
              {a.status === 'ACTIVE' && (
                <button
                  type="button"
                  onClick={() => handleRemoveAssignment(a.documentId)}
                  className="rounded-lg border border-rose-200 px-2.5 py-1 font-medium text-rose-600 hover:bg-rose-50"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Dependencies */}
      <section className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <h3 className="text-base font-bold text-slate-900">
          Task Dependencies ({dependencies.length})
        </h3>
        <form onSubmit={handleCreateDependency} className="grid gap-3 sm:grid-cols-4">
          <select
            value={depCategory}
            onChange={(e) => setDepCategory(e.target.value as DependencyCategory)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="INTERNAL_TASK">INTERNAL_TASK</option>
            <option value="CROSS_TEAM">CROSS_TEAM</option>
            <option value="EXTERNAL">EXTERNAL</option>
          </select>

          <select
            value={depRelType}
            onChange={(e) => setDepRelType(e.target.value as DependencyRelationshipType)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value="FINISH_TO_START">FINISH_TO_START (FS)</option>
            <option value="START_TO_START">START_TO_START (SS)</option>
            <option value="FINISH_TO_FINISH">FINISH_TO_FINISH (FF)</option>
            <option value="START_TO_FINISH">START_TO_FINISH (SF)</option>
          </select>

          {depCategory === 'EXTERNAL' ? (
            <>
              <input
                type="text"
                value={depExternalTitle}
                onChange={(e) => setDepExternalTitle(e.target.value)}
                placeholder="External dependency title"
                required
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={depExternalOwner}
                onChange={(e) => setDepExternalOwner(e.target.value)}
                placeholder="External owner (optional)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </>
          ) : (
            <select
              value={depPredecessorDocId}
              onChange={(e) => setDepPredecessorDocId(e.target.value)}
              required
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm sm:col-span-2"
            >
              <option value="">Select Predecessor Task...</option>
              {projectTasks
                .filter((pt) => pt.documentId !== task.documentId)
                .map((pt) => (
                  <option key={pt.documentId} value={pt.documentId}>
                    {pt.title} ({pt.status})
                  </option>
                ))}
            </select>
          )}

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Add Dependency
          </button>
        </form>

        <div className="space-y-2 text-xs">
          {dependencies.map((d) => (
            <div
              key={d.documentId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-4 py-2.5"
            >
              <div>
                <span className="font-bold text-slate-800">{d.category}</span> •{' '}
                <span className="font-mono">{d.relationshipType ?? 'FS'}</span> •{' '}
                <span className="font-semibold text-blue-700">
                  {d.category === 'EXTERNAL'
                    ? d.externalTitle
                    : `${d.predecessorTask?.title} (${d.predecessorTask?.status})`}
                </span>
                {d.isHoldingUpWork && (
                  <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    HOLDING UP WORK
                  </span>
                )}
              </div>
              <select
                value={d.status}
                onChange={(e) => handleDepStatusChange(d.documentId, e.target.value as DependencyStatus)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1"
              >
                <option value="PENDING">PENDING</option>
                <option value="IN_PROGRESS">IN_PROGRESS</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="DELAYED">DELAYED</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
          ))}
        </div>
      </section>

      <TaskIssuesPanel
        taskDocumentId={documentId}
        mode="manager"
        canManage={true}
      />
    </div>
  );
}
