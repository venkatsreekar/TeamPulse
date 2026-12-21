'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { TaskAssignmentSummary } from '@/types/teampulse';
import { TaskScheduleBadge } from './TaskScheduleBadge';

export default function ResourceTasksView() {
  const router = useRouter();
  const [assignments, setAssignments] = useState<TaskAssignmentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/task-assignments?pageSize=100', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/resource/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load your tasks');
      } else {
        setAssignments(Array.isArray(json.data) ? json.data : []);
      }
    } catch {
      setError('Unable to load your tasks');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadAssignments());
  }, [loadAssignments]);

  async function handleSetFocus(assignDocId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/task-assignments/${encodeURIComponent(assignDocId)}/focus`, {
      method: 'POST',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Unable to set current focus');
      return;
    }
    setFeedback('Current Focus updated.');
    await loadAssignments();
  }

  async function handleClearFocus(assignDocId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/task-assignments/${encodeURIComponent(assignDocId)}/clear-focus`,
      { method: 'POST' }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Unable to clear current focus');
      return;
    }
    setFeedback('Current Focus cleared.');
    await loadAssignments();
  }

  const activeAssignments = assignments.filter((a) => a.status === 'ACTIVE');
  const historyAssignments = assignments.filter((a) => a.status !== 'ACTIVE');

  // Group active assignments by project to display per-project Current Focus
  const byProject = new Map<string, { projectName: string; items: TaskAssignmentSummary[] }>();
  for (const a of activeAssignments) {
    const key = a.task?.project?.documentId ?? 'unknown';
    const label = a.task?.project
      ? `${a.task.project.projectKey} — ${a.task.project.name}`
      : 'Project';
    const existing = byProject.get(key) ?? { projectName: label, items: [] };
    existing.items.push(a);
    byProject.set(key, existing);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">My Assigned Tasks & Current Focus</h2>
        <p className="text-xs text-slate-500">
          Select one IN_PROGRESS task as your Current Focus per project.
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

      {loading ? (
        <div className="rounded-3xl bg-white/80 p-6 text-sm text-slate-500">Loading tasks...</div>
      ) : activeAssignments.length === 0 ? (
        <div className="rounded-3xl bg-white/80 p-8 text-center text-sm text-slate-500">
          No active task assignments.
        </div>
      ) : (
        Array.from(byProject.entries()).map(([projKey, group]) => {
          const focusItem = group.items.find((i) => i.isCurrentFocus);
          return (
            <section
              key={projKey}
              className="space-y-3 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900">{group.projectName}</h3>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                  {focusItem
                    ? `Current Focus: ${focusItem.task?.title}`
                    : 'No current task selected'}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                {group.items.map((a) => (
                  <div
                    key={a.documentId}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                      a.isCurrentFocus
                        ? 'border-emerald-300 bg-emerald-50/70'
                        : 'border-slate-200/80 bg-slate-50/60'
                    }`}
                  >
                    <div>
                      <Link
                        href={`/resource/my-work/tasks/${a.task?.documentId}`}
                        className="text-sm font-bold text-slate-900 hover:text-blue-700"
                      >
                        {a.task?.title}
                      </Link>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-slate-600">
                        <span>
                          Status: <span className="font-semibold">{a.task?.status}</span>
                        </span>
                        {a.task?.plannedDueDate && (
                          <span>• Due: {a.task.plannedDueDate}</span>
                        )}
                        <TaskScheduleBadge
                          state={a.task?.scheduleState}
                          label={a.task?.scheduleStateLabel}
                        />
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {a.isCurrentFocus ? (
                        <button
                          type="button"
                          onClick={() => handleClearFocus(a.documentId)}
                          className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Clear Focus
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={a.task?.status !== 'IN_PROGRESS'}
                          onClick={() => handleSetFocus(a.documentId)}
                          className="rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Set Current Focus
                        </button>
                      )}
                      <Link
                        href={`/resource/my-work/tasks/${a.task?.documentId}`}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-blue-600 hover:bg-slate-50"
                      >
                        Update
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })
      )}

      {historyAssignments.length > 0 && (
        <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
          <h3 className="text-base font-bold text-slate-900">
            Task Assignment History ({historyAssignments.length})
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            {historyAssignments.map((a) => (
              <div
                key={a.documentId}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
              >
                <span className="font-semibold text-slate-800">{a.task?.title}</span>
                <span className="text-slate-500">
                  {a.status} • {a.task?.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
