'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { DependencySummary, ProjectTaskSummary, V2TaskStatus } from '@/types/teampulse';
import { TaskScheduleBadge } from './TaskScheduleBadge';
import TaskIssuesPanel from './TaskIssuesPanel';

export default function ResourceTaskDetailView({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [task, setTask] = useState<ProjectTaskSummary | null>(null);
  const [dependencies, setDependencies] = useState<DependencySummary[]>([]);
  const [status, setStatus] = useState<V2TaskStatus>('TODO');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tRes, dRes] = await Promise.all([
        fetch(`/api/project-tasks/${encodeURIComponent(documentId)}`, { cache: 'no-store' }),
        fetch(`/api/dependencies?dependentTaskDocumentId=${encodeURIComponent(documentId)}`, {
          cache: 'no-store',
        }),
      ]);
      if (tRes.status === 401) {
        router.replace('/resource/login');
        router.refresh();
        return;
      }
      const [tJson, dJson] = await Promise.all([
        tRes.json().catch(() => ({})),
        dRes.json().catch(() => ({})),
      ]);
      if (!tRes.ok || !tJson.data) {
        setError(tJson.error || 'Task not found');
        return;
      }
      const t = tJson.data as ProjectTaskSummary;
      setTask(t);
      setStatus(t.status);
      if (dRes.ok) setDependencies(Array.isArray(dJson.data) ? dJson.data : []);
    } catch {
      setError('Unable to load task');
    } finally {
      setLoading(false);
    }
  }, [documentId, router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  async function handleUpdateProgress(e: React.FormEvent) {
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
          status,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update task');
        return;
      }
      setFeedback('Task status updated.');
      await loadData();
    } finally {
      setSaving(false);
    }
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
        <Link href="/resource/my-work/tasks" className="text-xs font-semibold text-blue-600 hover:underline">
          ← Back to My Tasks
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link href="/resource/my-work/tasks" className="inline-block text-xs font-semibold text-blue-600 hover:underline">
        ← Back to My Tasks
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

      <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold text-blue-700">
            {task.project?.projectKey} — {task.project?.name}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <TaskScheduleBadge state={task.scheduleState} label={task.scheduleStateLabel} />
            {task.plannedDueDate && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                Due: {task.plannedDueDate}
              </span>
            )}
          </div>
        </div>
        <h2 className="mt-1 text-xl font-bold text-slate-900">{task.title}</h2>
        {task.description && <p className="mt-2 text-sm text-slate-600">{task.description}</p>}

        <form onSubmit={handleUpdateProgress} className="mt-5 flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as V2TaskStatus)}
              className="mt-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="TODO">TODO</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="BLOCKED">BLOCKED</option>
              <option value="IN_REVIEW">IN_REVIEW</option>
              <option value="COMPLETED">COMPLETED</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? 'Updating...' : 'Update Status'}
          </button>
        </form>
      </section>

      {dependencies.length > 0 && (
        <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
          <h3 className="text-base font-bold text-slate-900">Dependencies ({dependencies.length})</h3>
          <div className="mt-3 space-y-2 text-xs">
            {dependencies.map((d) => (
              <div
                key={d.documentId}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
              >
                <span>
                  <span className="font-bold">{d.category}</span> ({d.relationshipType ?? 'FS'}):{' '}
                  {d.category === 'EXTERNAL'
                    ? d.externalTitle
                    : `${d.predecessorTask?.title} (${d.predecessorTask?.status})`}
                </span>
                <span className={d.isHoldingUpWork ? 'font-bold text-amber-700' : 'text-emerald-700'}>
                  {d.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      <TaskIssuesPanel
        taskDocumentId={documentId}
        mode="resource"
      />
    </div>
  );
}
