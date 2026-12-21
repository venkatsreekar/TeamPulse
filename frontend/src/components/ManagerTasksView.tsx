'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type {
  DependencySummary,
  ProjectSummary,
  ProjectTaskSummary,
  V2TaskPriority,
} from '@/types/teampulse';
import { TaskScheduleBadge } from './TaskScheduleBadge';

export default function ManagerTasksView() {
  const router = useRouter();
  const [tasks, setTasks] = useState<ProjectTaskSummary[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [dependencies, setDependencies] = useState<DependencySummary[]>([]);

  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create Task form
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectDocId, setProjectDocId] = useState('');
  const [teamDocId, setTeamDocId] = useState('');
  const [priority, setPriority] = useState<V2TaskPriority>('MEDIUM');
  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [plannedDueDate, setPlannedDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ pageSize: '100' });
      if (projectFilter) qs.set('projectDocumentId', projectFilter);
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());

      const [tRes, pRes, dRes] = await Promise.all([
        fetch(`/api/project-tasks?${qs.toString()}`, { cache: 'no-store' }),
        fetch('/api/projects?pageSize=100', { cache: 'no-store' }),
        fetch('/api/dependencies?pageSize=100', { cache: 'no-store' }),
      ]);
      if (tRes.status === 401 || pRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }
      const [tJson, pJson, dJson] = await Promise.all([
        tRes.json().catch(() => ({})),
        pRes.json().catch(() => ({})),
        dRes.json().catch(() => ({})),
      ]);
      if (tRes.ok) setTasks(Array.isArray(tJson.data) ? tJson.data : []);
      else setError(tJson.error || 'Failed to load tasks');
      if (pRes.ok) {
        const list = Array.isArray(pJson.data) ? (pJson.data as ProjectSummary[]) : [];
        setProjects(list.filter((p) => p.status !== 'ARCHIVED'));
      }
      if (dRes.ok) setDependencies(Array.isArray(dJson.data) ? dJson.data : []);
    } catch {
      setError('Unable to load tasks');
    } finally {
      setLoading(false);
    }
  }, [projectFilter, router, search, statusFilter]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  const selectedProjectObj = projects.find((p) => p.documentId === projectDocId) ?? null;

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/project-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || null,
          projectDocumentId: projectDocId,
          ...(teamDocId ? { teamDocumentId: teamDocId } : {}),
          priority,
          ...(plannedStartDate ? { plannedStartDate } : {}),
          ...(plannedDueDate ? { plannedDueDate } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to create task');
        return;
      }
      setTitle('');
      setDescription('');
      setTeamDocId('');
      setPlannedStartDate('');
      setPlannedDueDate('');
      setCreateOpen(false);
      setFeedback(`Task "${json.data?.title}" created.`);
      await loadData();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Tasks & Dependencies</h2>
          <p className="text-xs text-slate-500">
            Create project tasks, assign allocated Resources, and manage FS/SS/FF/SF dependencies.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen((prev) => !prev)}
          className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          {createOpen ? 'Close Form' : '+ Create Task'}
        </button>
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

      {createOpen && (
        <form
          onSubmit={handleCreateTask}
          className="space-y-4 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md"
        >
          <h3 className="text-base font-bold text-slate-900">New Project Task</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title"
              required
              minLength={2}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <select
              value={projectDocId}
              onChange={(e) => {
                setProjectDocId(e.target.value);
                setTeamDocId('');
              }}
              required
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select Project...</option>
              {projects.map((p) => (
                <option key={p.documentId} value={p.documentId}>
                  {p.projectKey} — {p.name}
                </option>
              ))}
            </select>
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Task description (optional)"
            rows={2}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          />

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Team</span>
              <select
                value={teamDocId}
                onChange={(e) => setTeamDocId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Optional Team...</option>
                {(selectedProjectObj?.teams ?? []).map((t) => (
                  <option key={t.documentId} value={t.documentId}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Priority</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as V2TaskPriority)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Start Date</span>
              <input
                type="date"
                value={plannedStartDate}
                onChange={(e) => setPlannedStartDate(e.target.value)}
                aria-label="Planned Start Date"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-600">Due Date</span>
              <input
                type="date"
                value={plannedDueDate}
                onChange={(e) => setPlannedDueDate(e.target.value)}
                aria-label="Planned Due Date"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {submitting ? 'Creating...' : 'Create Task'}
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tasks..."
          className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-sm"
        />
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-sm"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.documentId} value={p.documentId}>
              {p.projectKey} — {p.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="TODO">TODO</option>
          <option value="IN_PROGRESS">IN_PROGRESS</option>
          <option value="BLOCKED">BLOCKED</option>
          <option value="IN_REVIEW">IN_REVIEW</option>
          <option value="COMPLETED">COMPLETED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </div>

      {loading ? (
        <div className="rounded-3xl bg-white/80 p-6 text-sm text-slate-500">Loading tasks...</div>
      ) : tasks.length === 0 ? (
        <div className="rounded-3xl bg-white/80 p-8 text-center text-sm text-slate-500">
          No tasks found. Create your first project task above.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {tasks.map((t) => {
            const activeDeps = dependencies.filter(
              (d) => d.dependentTask?.documentId === t.documentId && d.isHoldingUpWork
            );
            return (
              <div
                key={t.documentId}
                className="flex flex-col justify-between rounded-3xl border border-white/80 bg-white/85 p-5 shadow-sm backdrop-blur-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-blue-700">
                        {t.project?.projectKey}
                      </span>
                      <Link
                        href={`/manager/tasks/${t.documentId}`}
                        className="block text-base font-bold text-slate-900 hover:text-blue-700"
                      >
                        {t.title}
                      </Link>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      {t.status}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>Priority: {t.priority}</span>
                    <span>Due: {t.plannedDueDate || '—'}</span>
                    <TaskScheduleBadge state={t.scheduleState} label={t.scheduleStateLabel} />
                    <span>Assignees: {t.assignments.filter((a) => a.status === 'ACTIVE').length}</span>
                  </div>
                  {activeDeps.length > 0 && (
                    <div className="mt-2 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                      Holding up work: {activeDeps.length} unresolved{' '}
                      {activeDeps.length === 1 ? 'dependency' : 'dependencies'}
                    </div>
                  )}
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <Link
                    href={`/manager/tasks/${t.documentId}`}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Manage Task, Assignments & Dependencies →
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
