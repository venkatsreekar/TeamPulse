'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  formatCalendarDate,
  formatDurationMinutes,
  formatTimestamp,
  getUserDisplayName,
  getUserInitials,
  isContributorRole,
  isTaskOverdue,
  splitDurationMinutes,
} from '@/lib/format';
import type {
  PaginationMeta,
  SanitizedUser,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '@/types/teampulse';
import {
  BlockedTaskBadge,
  BlockerSeverityBadge,
  BlockerStatusBadge,
  InactiveBadge,
  TaskPriorityBadge,
  TaskStatusBadge,
} from './Badges';
import { CloseIcon, PlusIcon, RefreshIcon, SearchIcon } from './Icons';

interface TasksViewProps {
  user: SanitizedUser;
}

const TASK_STATUSES: TaskStatus[] = ['To Do', 'In Progress', 'Review', 'Completed'];
const TASK_PRIORITIES: TaskPriority[] = ['Low', 'Medium', 'High'];

const DURATION_PRESETS = [
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '3h', minutes: 180 },
  { label: '1d', minutes: 1440 },
  { label: '2d', minutes: 2880 },
] as const;

interface TaskFormState {
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  durationDays: string;
  durationHours: string;
  durationMinutes: string;
  assigneeId: string;
}

const EMPTY_FORM: TaskFormState = {
  title: '',
  description: '',
  status: 'To Do',
  priority: 'Medium',
  dueDate: '',
  durationDays: '',
  durationHours: '',
  durationMinutes: '',
  assigneeId: '',
};

export default function TasksView({ user }: TasksViewProps) {
  const router = useRouter();
  const isAdmin = user.role?.name === 'Admin';
  const isTeamLead = user.role?.name === 'Team Lead';
  const canManageTasks = isAdmin || isTeamLead;
  const isDeveloper = isContributorRole(user.role?.name);

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 25,
    pageCount: 1,
    total: 0,
  });
  const [activeMembers, setActiveMembers] = useState<SanitizedUser[]>([]);
  const [allMembers, setAllMembers] = useState<SanitizedUser[]>([]);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [page, setPage] = useState(1);

  // UI states
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  // Modals
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [form, setForm] = useState<TaskFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const assignableMembers = isAdmin
    ? activeMembers
    : activeMembers.filter((member) => isContributorRole(member.role?.name));

  function canEditTaskDetails(task: TaskItem): boolean {
    if (isAdmin) return true;
    if (isTeamLead) {
      return isContributorRole(task.assignee?.role?.name);
    }
    return false;
  }

  function canUpdateTaskProgress(task: TaskItem): boolean {
    const isAssignedToMe = Number(task.assignee?.id) === Number(user.id);
    if (!isAssignedToMe) return false;
    return isDeveloper || isTeamLead;
  }

  function canWriteAssigneeNote(task: TaskItem): boolean {
    return Number(task.assignee?.id) === Number(user.id);
  }

  function openTaskDetail(task: TaskItem) {
    setSelectedTask(task);
    setNoteDraft(task.assigneeNote ?? '');
    setNoteError(null);
  }

  const buildTaskQuery = useCallback(() => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', '15');
    if (statusFilter) params.set('status', statusFilter);
    if (priorityFilter) params.set('priority', priorityFilter);
    if (canManageTasks && assigneeFilter) params.set('assignee', assigneeFilter);
    if (appliedSearch) params.set('q', appliedSearch);
    return params.toString();
  }, [page, statusFilter, priorityFilter, assigneeFilter, appliedSearch, canManageTasks]);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/tasks?${buildTaskQuery()}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load tasks.');
        return;
      }
      setTasks(Array.isArray(json.data) ? json.data : []);
      if (json.meta?.pagination) {
        setPagination(json.meta.pagination);
      }
    } catch {
      setError('Unable to reach server while fetching tasks.');
    } finally {
      setLoading(false);
    }
  }, [buildTaskQuery, router]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/tasks?${buildTaskQuery()}`, { cache: 'no-store' });
        if (cancelled) return;
        if (res.status === 401) {
          router.replace('/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error || 'Failed to load tasks.');
          return;
        }
        setError(null);
        setTasks(Array.isArray(json.data) ? json.data : []);
        if (json.meta?.pagination) {
          setPagination(json.meta.pagination);
        }
      } catch {
        if (!cancelled) {
          setError('Unable to reach server while fetching tasks.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [buildTaskQuery, router]);

  useEffect(() => {
    if (!canManageTasks) return;
    let cancelled = false;
    (async () => {
      try {
        const [activeRes, allRes] = await Promise.all([
          fetch('/api/team-members?activeOnly=true&pageSize=100', { cache: 'no-store' }),
          fetch('/api/team-members?pageSize=100', { cache: 'no-store' }),
        ]);
        if (cancelled) return;
        if (activeRes.ok) {
          const activeJson = await activeRes.json().catch(() => ({}));
          if (!cancelled) {
            setActiveMembers(Array.isArray(activeJson.data) ? activeJson.data : []);
          }
        }
        if (allRes.ok) {
          const allJson = await allRes.json().catch(() => ({}));
          if (!cancelled) {
            setAllMembers(Array.isArray(allJson.data) ? allJson.data : []);
          }
        }
      } catch {
        // Non-fatal; task modal surfaces empty dropdown notice if unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canManageTasks]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  function clearFilters() {
    setSearchInput('');
    setAppliedSearch('');
    setStatusFilter('');
    setPriorityFilter('');
    setAssigneeFilter('');
    setPage(1);
  }

  function openCreateModal() {
    setFormMode('create');
    setEditingTask(null);
    setForm(EMPTY_FORM);
    setFormError(null);
  }

  function openEditModal(task: TaskItem) {
    const split = splitDurationMinutes(task.estimatedDurationMinutes);
    setFormMode('edit');
    setEditingTask(task);
    setForm({
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate ?? '',
      durationDays: split.days > 0 ? String(split.days) : '',
      durationHours: split.hours > 0 ? String(split.hours) : '',
      durationMinutes: split.minutes > 0 ? String(split.minutes) : '',
      assigneeId: task.assignee && !task.assignee.blocked ? String(task.assignee.id) : '',
    });
    setFormError(null);
  }

  function applyDurationPreset(totalMinutes: number) {
    const split = splitDurationMinutes(totalMinutes);
    setForm((f) => ({
      ...f,
      durationDays: split.days > 0 ? String(split.days) : '',
      durationHours: split.hours > 0 ? String(split.hours) : '',
      durationMinutes: split.minutes > 0 ? String(split.minutes) : '',
    }));
  }

  function computeFormDurationMinutes(): { value: number | null; error: string | null } {
    const rawDays = form.durationDays.trim();
    const rawHours = form.durationHours.trim();
    const rawMins = form.durationMinutes.trim();
    if (!rawDays && !rawHours && !rawMins) {
      return { value: null, error: null };
    }
    const days = rawDays ? Number(rawDays) : 0;
    const hours = rawHours ? Number(rawHours) : 0;
    const mins = rawMins ? Number(rawMins) : 0;
    if (
      !Number.isInteger(days) ||
      !Number.isInteger(hours) ||
      !Number.isInteger(mins) ||
      days < 0 ||
      hours < 0 ||
      mins < 0
    ) {
      return { value: null, error: 'Duration days, hours, and minutes must be whole numbers.' };
    }
    const total = days * 1440 + hours * 60 + mins;
    if (total === 0) {
      return { value: null, error: null };
    }
    if (total > 525600) {
      return { value: null, error: 'Estimated duration cannot exceed 365 days.' };
    }
    return { value: total, error: null };
  }

  function closeFormModal() {
    setFormMode(null);
    setEditingTask(null);
    setFormError(null);
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const title = form.title.trim();
    const description = form.description.trim();

    if (title.length < 2) {
      setFormError('Task title must be at least 2 characters.');
      return;
    }
    if (!description) {
      setFormError('Task description is required.');
      return;
    }

    if (formMode === 'create' && !form.assigneeId) {
      setFormError('Please select an active assignee.');
      return;
    }

    const durationParsed = computeFormDurationMinutes();
    if (durationParsed.error) {
      setFormError(durationParsed.error);
      return;
    }

    const editingInactiveAssignee =
      formMode === 'edit' && Boolean(editingTask?.assignee?.blocked);

    const dataPayload: Record<string, string | number | null> = {
      title,
      description,
      status: form.status,
      priority: form.priority,
      dueDate: form.dueDate ? form.dueDate : null,
      estimatedDurationMinutes: durationParsed.value,
    };

    if (formMode === 'create') {
      dataPayload.assignee = Number(form.assigneeId);
    } else if (formMode === 'edit') {
      if (form.assigneeId) {
        dataPayload.assignee = Number(form.assigneeId);
      } else if (!editingInactiveAssignee) {
        setFormError('Please select an active assignee.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const url =
        formMode === 'create'
          ? '/api/tasks'
          : `/api/tasks/${encodeURIComponent(editingTask!.documentId)}`;
      const method = formMode === 'create' ? 'POST' : 'PUT';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: dataPayload }),
      });

      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(json.error || 'Unable to save task.');
        return;
      }

      closeFormModal();
      setFeedback(formMode === 'create' ? 'Task created successfully.' : 'Task updated successfully.');
      if (selectedTask && json.data?.documentId === selectedTask.documentId) {
        setSelectedTask(json.data);
      }
      await loadTasks();
    } catch {
      setFormError('Unable to reach server while saving task.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeveloperStatusChange(task: TaskItem, nextStatus: TaskStatus) {
    if (task.status === nextStatus) return;
    setUpdatingStatusId(task.documentId);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch(`/api/tasks/${encodeURIComponent(task.documentId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { status: nextStatus } }),
      });

      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update task status.');
        return;
      }

      const updatedTask = json.data as TaskItem;
      setTasks((prev) =>
        prev.map((item) => (item.documentId === updatedTask.documentId ? updatedTask : item))
      );
      if (selectedTask?.documentId === updatedTask.documentId) {
        setSelectedTask(updatedTask);
      }
      setFeedback(`Updated "${updatedTask.title}" to ${updatedTask.status}.`);
    } catch {
      setError('Unable to reach server while updating task status.');
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleSaveAssigneeNote(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedTask) return;
    setNoteError(null);
    setNoteSaving(true);

    try {
      const normalizedNote = noteDraft.trim();
      const res = await fetch(`/api/tasks/${encodeURIComponent(selectedTask.documentId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { assigneeNote: normalizedNote || null } }),
      });

      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNoteError(json.error || 'Failed to save task note.');
        return;
      }

      const updatedTask = json.data as TaskItem;
      setTasks((prev) =>
        prev.map((item) => (item.documentId === updatedTask.documentId ? updatedTask : item))
      );
      setSelectedTask(updatedTask);
      setNoteDraft(updatedTask.assigneeNote ?? '');
      setFeedback(
        updatedTask.assigneeNote
          ? `Saved note on "${updatedTask.title}".`
          : `Cleared note on "${updatedTask.title}".`
      );
    } catch {
      setNoteError('Unable to reach server while saving task note.');
    } finally {
      setNoteSaving(false);
    }
  }

  const hasFilters = Boolean(appliedSearch || statusFilter || priorityFilter || assigneeFilter);

  return (
    <div className="space-y-6">
      {/* Page Header & Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {isDeveloper ? 'My Assigned Tasks' : 'Team Tasks'}
          </h2>
          <p className="text-xs text-slate-500">
            {isDeveloper
              ? 'View tasks assigned to you and update progress status.'
              : 'Create, assign, filter, and track tasks across the team.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadTasks}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {canManageTasks && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <PlusIcon className="h-4 w-4" />
              Create Task
            </button>
          )}
        </div>
      </div>

      {/* Feedback & Error Alerts */}
      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold text-emerald-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={loadTasks}
            className="text-xs font-semibold text-rose-800 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 items-center gap-2">
            <div className="relative flex-1 max-w-md">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search tasks by title or description..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Statuses</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Priorities</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            {canManageTasks && (
              <select
                aria-label="Filter by assignee"
                value={assigneeFilter}
                onChange={(e) => {
                  setAssigneeFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="">All Assignees</option>
                {allMembers.map((member) => (
                  <option key={member.id} value={String(member.id)}>
                    {getUserDisplayName(member)}
                    {member.blocked ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
            )}

            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-xl px-2.5 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tasks List */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-6">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-semibold text-slate-800">No tasks found</p>
            <p className="mt-1 text-sm text-slate-500">
              {hasFilters
                ? 'Try adjusting or clearing your active filters.'
                : canManageTasks
                  ? 'Create the first team task using the button above.'
                  : 'You currently have no tasks assigned to you.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Task</th>
                    <th className="px-4 py-3.5">Priority</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Due / Est. Time</th>
                    <th className="px-4 py-3.5">Assignee</th>
                    <th className="px-4 py-3.5">Created By</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tasks.map((task) => {
                    const isUpdating = updatingStatusId === task.documentId;
                    const canProgress = canUpdateTaskProgress(task);
                    const canEdit = canEditTaskDetails(task);
                    const canNote = canWriteAssigneeNote(task);
                    const overdue = isTaskOverdue(task.dueDate, task.status);
                    return (
                      <tr key={task.documentId} className="hover:bg-slate-50/60">
                        <td className="px-5 py-4 max-w-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openTaskDetail(task)}
                              className="text-left font-semibold text-slate-900 hover:text-blue-600"
                            >
                              {task.title}
                            </button>
                            <BlockedTaskBadge count={task.unresolvedBlockerCount ?? 0} />
                            {task.assigneeNote && (
                              <span className="inline-flex items-center rounded-full border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                                Note
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                            {task.description}
                          </p>
                        </td>
                        <td className="px-4 py-4">
                          <TaskPriorityBadge priority={task.priority} />
                        </td>
                        <td className="px-4 py-4">
                          {canProgress ? (
                            <select
                              aria-label={`Status for ${task.title}`}
                              value={task.status}
                              disabled={isUpdating}
                              onChange={(e) =>
                                handleDeveloperStatusChange(task, e.target.value as TaskStatus)
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                            >
                              {TASK_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <TaskStatusBadge status={task.status} />
                          )}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-xs text-slate-600">
                          <div className={overdue ? 'font-medium text-rose-600' : ''}>
                            {formatCalendarDate(task.dueDate)}
                            {overdue ? ' (Overdue)' : ''}
                          </div>
                          {task.estimatedDurationMinutes ? (
                            <div className="mt-0.5 text-[11px] text-slate-400">
                              Est: {formatDurationMinutes(task.estimatedDurationMinutes)}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-4">
                          {task.assignee ? (
                            <div className="flex items-center gap-2">
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-semibold text-blue-700">
                                {getUserInitials(task.assignee)}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-medium text-slate-800">
                                  {getUserDisplayName(task.assignee)}
                                </span>
                                {task.assignee.blocked && <InactiveBadge />}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                            <span>{getUserDisplayName(task.createdBy)}</span>
                            {task.createdBy?.blocked && <InactiveBadge />}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openTaskDetail(task)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              {canNote ? 'View / Note' : 'View'}
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditModal(task)}
                                className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                Edit
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {tasks.map((task) => {
                const isUpdating = updatingStatusId === task.documentId;
                const canProgress = canUpdateTaskProgress(task);
                const canEdit = canEditTaskDetails(task);
                const canNote = canWriteAssigneeNote(task);
                const overdue = isTaskOverdue(task.dueDate, task.status);
                return (
                  <div key={task.documentId} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openTaskDetail(task)}
                          className="text-left text-sm font-semibold text-slate-900 hover:text-blue-600"
                        >
                          {task.title}
                        </button>
                        <BlockedTaskBadge count={task.unresolvedBlockerCount ?? 0} />
                        {task.assigneeNote && (
                          <span className="inline-flex items-center rounded-full border border-amber-200/80 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                            Note
                          </span>
                        )}
                      </div>
                      <TaskPriorityBadge priority={task.priority} />
                    </div>
                    <p className="line-clamp-2 text-xs text-slate-500">{task.description}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 text-slate-600">
                        <span>Assignee: {getUserDisplayName(task.assignee)}</span>
                        {task.assignee?.blocked && <InactiveBadge />}
                      </div>
                      <div className="flex items-center gap-2 text-slate-500">
                        <span className={overdue ? 'font-medium text-rose-600' : ''}>
                          Due: {formatCalendarDate(task.dueDate)}
                          {overdue ? ' (Overdue)' : ''}
                        </span>
                        {task.estimatedDurationMinutes ? (
                          <span>• Est: {formatDurationMinutes(task.estimatedDurationMinutes)}</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      {canProgress ? (
                        <select
                          aria-label={`Status for ${task.title}`}
                          value={task.status}
                          disabled={isUpdating}
                          onChange={(e) =>
                            handleDeveloperStatusChange(task, e.target.value as TaskStatus)
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                        >
                          {TASK_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <TaskStatusBadge status={task.status} />
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openTaskDetail(task)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          {canNote ? 'View / Note' : 'View'}
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(task)}
                            className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Pagination */}
        {pagination.pageCount > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            <span>
              Page {pagination.page} of {pagination.pageCount} ({pagination.total} tasks)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.pageCount}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Task Detail Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <TaskStatusBadge status={selectedTask.status} />
                  <TaskPriorityBadge priority={selectedTask.priority} />
                  <BlockedTaskBadge count={selectedTask.unresolvedBlockerCount ?? 0} />
                </div>
                <h3 className="mt-2.5 text-lg font-semibold text-slate-900">
                  {selectedTask.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close task details"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700 whitespace-pre-wrap">
              {selectedTask.description}
            </div>

            <dl className="mt-5 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-400">Assignee</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                  <span>{getUserDisplayName(selectedTask.assignee)}</span>
                  {selectedTask.assignee?.blocked && <InactiveBadge />}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400">Created By</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                  <span>{getUserDisplayName(selectedTask.createdBy)}</span>
                  {selectedTask.createdBy?.blocked && <InactiveBadge />}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400">Due Date</dt>
                <dd className="mt-0.5 font-medium text-slate-800">
                  {formatCalendarDate(selectedTask.dueDate)}
                  {isTaskOverdue(selectedTask.dueDate, selectedTask.status) && (
                    <span className="ml-1.5 text-rose-600">(Overdue)</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400">Estimated Duration</dt>
                <dd className="mt-0.5 font-medium text-slate-800">
                  {formatDurationMinutes(selectedTask.estimatedDurationMinutes)}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400">Created At</dt>
                <dd className="mt-0.5 font-medium text-slate-800">
                  {formatTimestamp(selectedTask.createdAt)}
                </dd>
              </div>
            </dl>

            {canUpdateTaskProgress(selectedTask) && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <label
                  htmlFor="detail-status"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Update Progress Status
                </label>
                <select
                  id="detail-status"
                  value={selectedTask.status}
                  disabled={updatingStatusId === selectedTask.documentId}
                  onChange={(e) =>
                    handleDeveloperStatusChange(selectedTask, e.target.value as TaskStatus)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(canWriteAssigneeNote(selectedTask) || selectedTask.assigneeNote) && (
              <div className="mt-4 rounded-xl border border-amber-200/80 bg-amber-50/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-amber-900">
                    Assignee Note (Time Estimate / Help Needed / Delay Reason)
                  </p>
                  {selectedTask.assigneeNoteUpdatedAt && (
                    <span className="text-[11px] text-amber-700">
                      Updated {formatTimestamp(selectedTask.assigneeNoteUpdatedAt)}
                    </span>
                  )}
                </div>

                {canWriteAssigneeNote(selectedTask) ? (
                  <form onSubmit={handleSaveAssigneeNote} className="mt-2.5 space-y-2.5">
                    {isTaskOverdue(selectedTask.dueDate, selectedTask.status) && (
                      <p className="text-[11px] font-medium text-rose-700">
                        This task is past its due date — let your lead know why it is not completed yet or what help is needed.
                      </p>
                    )}
                    {noteError && (
                      <p role="alert" className="text-xs font-medium text-rose-700">
                        {noteError}
                      </p>
                    )}
                    <textarea
                      rows={3}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="e.g. Needs 2 extra hours and backend API help, or explain why it couldn't be completed on time..."
                      className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={noteSaving}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
                      >
                        {noteSaving ? 'Saving...' : 'Save Note'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-2 whitespace-pre-wrap text-xs text-slate-800">
                    {selectedTask.assigneeNote}
                  </p>
                )}
              </div>
            )}

            {(selectedTask.activeBlockers?.length ?? 0) > 0 && (
              <div className="mt-4 rounded-xl border border-rose-200/80 bg-rose-50/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-rose-800">
                    Active Linked Blockers ({selectedTask.activeBlockers?.length})
                  </p>
                  <Link
                    href={`/blockers?relatedTask=${encodeURIComponent(selectedTask.documentId)}`}
                    className="text-xs font-semibold text-rose-700 hover:underline"
                  >
                    View in Blockers →
                  </Link>
                </div>
                <ul className="mt-2.5 space-y-2">
                  {selectedTask.activeBlockers?.map((blk) => (
                    <li
                      key={blk.documentId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200/60 bg-white px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-slate-900">{blk.title}</span>
                      <div className="flex items-center gap-1.5">
                        <BlockerSeverityBadge severity={blk.severity} />
                        <BlockerStatusBadge status={blk.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              {isDeveloper && (
                <Link
                  href={`/blockers?reportForTask=${encodeURIComponent(selectedTask.documentId)}`}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  Report Blocker for This Task
                </Link>
              )}
              {canEditTaskDetails(selectedTask) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedTask;
                    setSelectedTask(null);
                    openEditModal(target);
                  }}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Edit Task
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Task Modal (Admin & Team Lead Only) */}
      {canManageTasks && formMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {formMode === 'create' ? 'Create New Task' : 'Edit Task'}
              </h3>
              <button
                type="button"
                onClick={closeFormModal}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <CloseIcon />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="task-title" className="mb-1 block text-xs font-semibold text-slate-700">
                  Title *
                </label>
                <input
                  id="task-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Implement OAuth session refresh"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="task-description"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Description *
                </label>
                <textarea
                  id="task-description"
                  rows={3}
                  required
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Clear acceptance criteria and technical details..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="task-priority"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Priority
                  </label>
                  <select
                    id="task-priority"
                    value={form.priority}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, priority: e.target.value as TaskPriority }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="task-status"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Status
                  </label>
                  <select
                    id="task-status"
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, status: e.target.value as TaskStatus }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="task-due-date"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Due Date
                  </label>
                  <input
                    id="task-due-date"
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="block text-xs font-semibold text-slate-700">
                    Estimated Duration (Optional)
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => applyDurationPreset(preset.minutes)}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                      >
                        {preset.label}
                      </button>
                    ))}
                    {(form.durationDays || form.durationHours || form.durationMinutes) && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            durationDays: '',
                            durationHours: '',
                            durationMinutes: '',
                          }))
                        }
                        className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="task-duration-days" className="mb-1 block text-[11px] text-slate-500">
                      Days
                    </label>
                    <input
                      id="task-duration-days"
                      type="number"
                      min={0}
                      max={365}
                      value={form.durationDays}
                      onChange={(e) => setForm((f) => ({ ...f, durationDays: e.target.value }))}
                      placeholder="0"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="task-duration-hours" className="mb-1 block text-[11px] text-slate-500">
                      Hours
                    </label>
                    <input
                      id="task-duration-hours"
                      type="number"
                      min={0}
                      max={23}
                      value={form.durationHours}
                      onChange={(e) => setForm((f) => ({ ...f, durationHours: e.target.value }))}
                      placeholder="0"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="task-duration-mins" className="mb-1 block text-[11px] text-slate-500">
                      Minutes
                    </label>
                    <input
                      id="task-duration-mins"
                      type="number"
                      min={0}
                      max={59}
                      value={form.durationMinutes}
                      onChange={(e) => setForm((f) => ({ ...f, durationMinutes: e.target.value }))}
                      placeholder="0"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
                {(() => {
                  const preview = computeFormDurationMinutes();
                  return preview.value ? (
                    <p className="mt-1.5 text-[11px] font-medium text-blue-700">
                      Total estimated time: {formatDurationMinutes(preview.value)}
                    </p>
                  ) : null;
                })()}
              </div>

              <div>
                <label
                  htmlFor="task-assignee"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  {isTeamLead
                    ? 'Assignee (Active Developers & Testers Only) *'
                    : 'Assignee (Active Members Only) *'}
                </label>
                {formMode === 'edit' && editingTask?.assignee?.blocked && (
                  <p className="mb-1.5 text-[11px] text-amber-700">
                    Currently assigned to inactive user ({getUserDisplayName(editingTask.assignee)}).
                    Select an active member to reassign, or leave unchanged to preserve historical assignee.
                  </p>
                )}
                <select
                  id="task-assignee"
                  value={form.assigneeId}
                  onChange={(e) => setForm((f) => ({ ...f, assigneeId: e.target.value }))}
                  className={`w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
                    form.assigneeId ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  <option value="" disabled={formMode === 'create'} className="text-slate-400">
                    {formMode === 'edit' && editingTask?.assignee?.blocked
                      ? 'Keep current inactive assignee (or choose active)'
                      : 'Select an assignee...'}
                  </option>
                  {assignableMembers.map((member) => (
                    <option key={member.id} value={String(member.id)} className="text-slate-900">
                      {getUserDisplayName(member)} ({member.role?.name})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeFormModal}
                  disabled={submitting}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 disabled:bg-blue-400"
                >
                  {submitting
                    ? 'Saving...'
                    : formMode === 'create'
                      ? 'Create Task'
                      : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
