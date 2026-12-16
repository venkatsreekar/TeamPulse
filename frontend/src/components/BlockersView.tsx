'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  formatTimestamp,
  getUserDisplayName,
  getUserInitials,
  isContributorRole,
  isSafeHttpUrl,
} from '@/lib/format';
import type {
  BlockerItem,
  BlockerSeverity,
  BlockerStatus,
  KnowledgeCategory,
  PaginationMeta,
  SanitizedUser,
  TaskItem,
} from '@/types/teampulse';
import { BlockerSeverityBadge, BlockerStatusBadge, InactiveBadge, TaskStatusBadge } from './Badges';
import { CloseIcon, PlusIcon, RefreshIcon, SearchIcon } from './Icons';

interface BlockersViewProps {
  user: SanitizedUser;
  initialRelatedTask?: string;
  initialReportForTask?: string;
}

const BLOCKER_SEVERITIES: BlockerSeverity[] = ['Low', 'Medium', 'High'];
const BLOCKER_STATUSES: BlockerStatus[] = ['Open', 'In Progress', 'Resolved'];
const KNOWLEDGE_CATEGORIES: KnowledgeCategory[] = [
  'Frontend',
  'Backend',
  'Database',
  'DevOps',
  'Other',
];

export default function BlockersView({
  user,
  initialRelatedTask = '',
  initialReportForTask = '',
}: BlockersViewProps) {
  const router = useRouter();
  const isDeveloper = isContributorRole(user.role?.name);
  const canManageBlockers =
    user.role?.name === 'Admin' || user.role?.name === 'Team Lead';

  const [blockers, setBlockers] = useState<BlockerItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 15,
    pageCount: 1,
    total: 0,
  });
  const [activeMembers, setActiveMembers] = useState<SanitizedUser[]>([]);
  const [allMembers, setAllMembers] = useState<SanitizedUser[]>([]);
  const [availableTasks, setAvailableTasks] = useState<TaskItem[]>([]);
  const [createdArticleLinks, setCreatedArticleLinks] = useState<Record<string, string>>({});

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [assignedToFilter, setAssignedToFilter] = useState('');
  const [relatedTaskFilter, setRelatedTaskFilter] = useState(initialRelatedTask);
  const [page, setPage] = useState(1);

  // UI state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; articleDocId?: string } | null>(
    null
  );

  // Detail modal
  const [selectedBlocker, setSelectedBlocker] = useState<BlockerItem | null>(null);

  // Report modal (Developer only)
  const [reportOpen, setReportOpen] = useState(() =>
    Boolean(isDeveloper && initialReportForTask)
  );
  const [reportForm, setReportForm] = useState<{
    title: string;
    description: string;
    severity: BlockerSeverity;
    relatedTaskId: string;
  }>(() => ({
    title: '',
    description: '',
    severity: 'Medium',
    relatedTaskId: isDeveloper ? initialReportForTask : '',
  }));
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSubmitting, setReportSubmitting] = useState(false);

  // Manage / Resolve modal
  const [editingBlocker, setEditingBlocker] = useState<BlockerItem | null>(null);
  const [editForm, setEditForm] = useState<{
    title: string;
    description: string;
    severity: BlockerSeverity;
    status: BlockerStatus;
    assignedToId: string;
    relatedTaskId: string;
    resolutionNotes: string;
  }>({
    title: '',
    description: '',
    severity: 'Medium',
    status: 'Open',
    assignedToId: '',
    relatedTaskId: '',
    resolutionNotes: '',
  });
  const [editError, setEditError] = useState<string | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);

  // Convert to Knowledge modal
  const [convertingBlocker, setConvertingBlocker] = useState<BlockerItem | null>(null);
  const [convertForm, setConvertForm] = useState<{
    title: string;
    summary: string;
    content: string;
    category: KnowledgeCategory;
    sourceUrl: string;
  }>({
    title: '',
    summary: '',
    content: '',
    category: 'Backend',
    sourceUrl: '',
  });
  const [convertError, setConvertError] = useState<string | null>(null);
  const [convertSubmitting, setConvertSubmitting] = useState(false);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', '15');
    if (statusFilter) params.set('status', statusFilter);
    if (severityFilter) params.set('severity', severityFilter);
    if (canManageBlockers && assignedToFilter) params.set('assignedTo', assignedToFilter);
    if (relatedTaskFilter) params.set('relatedTask', relatedTaskFilter);
    if (appliedSearch) params.set('q', appliedSearch);
    return params.toString();
  }, [page, statusFilter, severityFilter, assignedToFilter, relatedTaskFilter, appliedSearch, canManageBlockers]);

  const loadBlockers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/blockers?${buildQuery()}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load blockers.');
        return;
      }
      setBlockers(Array.isArray(json.data) ? json.data : []);
      if (json.meta?.pagination) {
        setPagination(json.meta.pagination);
      }
    } catch {
      setError('Unable to reach server while fetching blockers.');
    } finally {
      setLoading(false);
    }
  }, [buildQuery, router]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/blockers?${buildQuery()}`, { cache: 'no-store' });
        if (cancelled) return;
        if (res.status === 401) {
          router.replace('/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error || 'Failed to load blockers.');
          return;
        }
        setError(null);
        setBlockers(Array.isArray(json.data) ? json.data : []);
        if (json.meta?.pagination) {
          setPagination(json.meta.pagination);
        }
      } catch {
        if (!cancelled) {
          setError('Unable to reach server while fetching blockers.');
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
  }, [buildQuery, router]);

  useEffect(() => {
    if (!canManageBlockers) return;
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
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canManageBlockers]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/tasks?pageSize=100', { cache: 'no-store' });
        if (!cancelled && res.ok) {
          const json = await res.json().catch(() => ({}));
          if (!cancelled) {
            setAvailableTasks(Array.isArray(json.data) ? json.data : []);
          }
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function openReportModal() {
    setReportForm({ title: '', description: '', severity: 'Medium', relatedTaskId: '' });
    setReportError(null);
    setReportOpen(true);
  }

  async function handleReportSubmit(e: React.FormEvent) {
    e.preventDefault();
    setReportError(null);

    const title = reportForm.title.trim();
    const description = reportForm.description.trim();
    if (title.length < 2) {
      setReportError('Blocker title must be at least 2 characters.');
      return;
    }
    if (!description) {
      setReportError('Blocker description is required.');
      return;
    }

    setReportSubmitting(true);
    try {
      const res = await fetch('/api/blockers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: {
            title,
            description,
            severity: reportForm.severity,
            ...(reportForm.relatedTaskId ? { relatedTask: reportForm.relatedTaskId } : {}),
          },
        }),
      });
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setReportError(json.error || 'Failed to report blocker.');
        return;
      }

      setReportOpen(false);
      setFeedback({ message: 'Blocker reported successfully.' });
      const filtersActive = Boolean(
        page !== 1 ||
          appliedSearch ||
          statusFilter ||
          severityFilter ||
          assignedToFilter ||
          relatedTaskFilter
      );
      if (filtersActive) {
        setPage(1);
        setSearchInput('');
        setAppliedSearch('');
        setStatusFilter('');
        setSeverityFilter('');
        setAssignedToFilter('');
        setRelatedTaskFilter('');
      } else {
        await loadBlockers();
      }
    } catch {
      setReportError('Unable to reach server while reporting blocker.');
    } finally {
      setReportSubmitting(false);
    }
  }

  function openEditModal(blocker: BlockerItem) {
    setEditingBlocker(blocker);
    setEditError(null);
    setEditForm({
      title: blocker.title,
      description: blocker.description,
      severity: blocker.severity,
      status: blocker.status,
      assignedToId:
        blocker.assignedTo && !blocker.assignedTo.blocked
          ? String(blocker.assignedTo.id)
          : '',
      relatedTaskId: blocker.relatedTask?.documentId ?? '',
      resolutionNotes: blocker.resolutionNotes ?? '',
    });
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBlocker) return;
    setEditError(null);

    const resolutionNotes = editForm.resolutionNotes.trim();
    if (editForm.status === 'Resolved' && !resolutionNotes) {
      setEditError('Resolution notes are mandatory when marking a blocker as Resolved.');
      return;
    }

    const dataPayload: Record<string, string | number | null> = {};

    if (canManageBlockers) {
      const title = editForm.title.trim();
      const description = editForm.description.trim();
      if (title.length < 2) {
        setEditError('Title must be at least 2 characters.');
        return;
      }
      if (!description) {
        setEditError('Description is required.');
        return;
      }
      dataPayload.title = title;
      dataPayload.description = description;
      dataPayload.severity = editForm.severity;
      dataPayload.status = editForm.status;
      dataPayload.resolutionNotes = resolutionNotes || null;
      dataPayload.relatedTask = editForm.relatedTaskId || null;

      // Preserve historical inactive assignee unless explicitly reassigned to an active member
      const wasInactiveAssignee = Boolean(editingBlocker.assignedTo?.blocked);
      if (editForm.assignedToId) {
        dataPayload.assignedTo = Number(editForm.assignedToId);
      } else if (!wasInactiveAssignee) {
        dataPayload.assignedTo = null;
      }
    } else {
      // Developer updating assigned blocker
      dataPayload.status = editForm.status;
      dataPayload.resolutionNotes = resolutionNotes || null;
    }

    setEditSubmitting(true);
    try {
      const res = await fetch(
        `/api/blockers/${encodeURIComponent(editingBlocker.documentId)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: dataPayload }),
        }
      );
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(json.error || 'Failed to update blocker.');
        return;
      }

      const updated = json.data as BlockerItem;
      setBlockers((prev) =>
        prev.map((item) => (item.documentId === updated.documentId ? updated : item))
      );
      setEditingBlocker(null);
      if (selectedBlocker?.documentId === updated.documentId) {
        setSelectedBlocker(updated);
      }
      setFeedback({ message: `Blocker "${updated.title}" updated (${updated.status}).` });
      await loadBlockers();
    } catch {
      setEditError('Unable to reach server while updating blocker.');
    } finally {
      setEditSubmitting(false);
    }
  }

  function openConvertModal(blocker: BlockerItem) {
    setConvertingBlocker(blocker);
    setConvertError(null);
    setConvertForm({
      title: blocker.title,
      summary: blocker.resolutionNotes || blocker.description,
      content: `Problem:\n${blocker.description}\n\nResolution:\n${blocker.resolutionNotes || ''}`,
      category: 'Backend',
      sourceUrl: '',
    });
  }

  async function handleConvertSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!convertingBlocker) return;
    setConvertError(null);

    const title = convertForm.title.trim();
    const summary = convertForm.summary.trim();
    const content = convertForm.content.trim();
    const sourceUrl = convertForm.sourceUrl.trim();

    if (title.length < 2) {
      setConvertError('Article title must be at least 2 characters.');
      return;
    }
    if (!summary) {
      setConvertError('Article summary is required.');
      return;
    }
    if (!content) {
      setConvertError('Article content is required.');
      return;
    }
    if (sourceUrl && !isSafeHttpUrl(sourceUrl)) {
      setConvertError('Source URL must be a valid http:// or https:// URL.');
      return;
    }

    setConvertSubmitting(true);
    try {
      const res = await fetch('/api/knowledge-articles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: {
            title,
            summary,
            content,
            category: convertForm.category,
            sourceUrl: sourceUrl || null,
            sourceBlocker: convertingBlocker.documentId,
          },
        }),
      });
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setConvertError(
          json.error || 'A knowledge article has already been created from this blocker.'
        );
        await loadBlockers();
        return;
      }
      if (!res.ok) {
        setConvertError(json.error || 'Failed to save knowledge article.');
        return;
      }

      const createdArticleDocId = json.data?.documentId as string | undefined;
      if (createdArticleDocId) {
        setCreatedArticleLinks((prev) => ({
          ...prev,
          [convertingBlocker.documentId]: createdArticleDocId,
        }));
      }
      setBlockers((prev) =>
        prev.map((item) =>
          item.documentId === convertingBlocker.documentId
            ? {
                ...item,
                hasKnowledgeArticle: true,
                knowledgeArticleDocumentId:
                  createdArticleDocId ?? item.knowledgeArticleDocumentId ?? null,
              }
            : item
        )
      );

      setConvertingBlocker(null);
      setSelectedBlocker(null);
      setFeedback({
        message: `Saved "${title}" to the Knowledge Library.`,
        articleDocId: createdArticleDocId,
      });
      await loadBlockers();
    } catch {
      setConvertError('Unable to reach server while saving knowledge article.');
    } finally {
      setConvertSubmitting(false);
    }
  }

  function canDeveloperEditBlocker(blocker: BlockerItem): boolean {
    return isDeveloper && Number(blocker.assignedTo?.id) === Number(user.id);
  }

  function canConvertBlocker(blocker: BlockerItem): boolean {
    if (blocker.status !== 'Resolved' || blocker.hasKnowledgeArticle) return false;
    if (canManageBlockers) return true;
    return (
      Number(blocker.reportedBy?.id) === Number(user.id) ||
      Number(blocker.assignedTo?.id) === Number(user.id)
    );
  }

  function getLinkedArticleHref(blocker: BlockerItem): string {
    const articleDocId =
      blocker.knowledgeArticleDocumentId || createdArticleLinks[blocker.documentId];
    return articleDocId
      ? `/knowledge?article=${encodeURIComponent(articleDocId)}`
      : `/knowledge?q=${encodeURIComponent(blocker.title)}`;
  }

  const hasFilters = Boolean(
    appliedSearch || statusFilter || severityFilter || assignedToFilter || relatedTaskFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Technical Blockers</h2>
          <p className="text-xs text-slate-500">
            {isDeveloper
              ? 'Report technical issues, resolve assigned blockers with notes, and save solutions to Knowledge.'
              : 'Review reported blockers, assign active members, track resolution, and curate reusable knowledge.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadBlockers}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {isDeveloper && (
            <button
              type="button"
              onClick={openReportModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <PlusIcon className="h-4 w-4" />
              Report Blocker
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <div className="flex flex-wrap items-center gap-3">
            <span>{feedback.message}</span>
            {feedback.articleDocId && (
              <Link
                href={`/knowledge?article=${encodeURIComponent(feedback.articleDocId)}`}
                className="font-semibold text-emerald-900 underline hover:text-emerald-700"
              >
                View Created Article →
              </Link>
            )}
          </div>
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
            onClick={loadBlockers}
            className="text-xs font-semibold text-rose-800 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setAppliedSearch(searchInput.trim());
            }}
            className="flex flex-1 items-center gap-2"
          >
            <div className="relative flex-1 max-w-md">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search blockers by title or description..."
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
              {BLOCKER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Severities</option>
              {BLOCKER_SEVERITIES.map((sev) => (
                <option key={sev} value={sev}>
                  {sev}
                </option>
              ))}
            </select>

            {canManageBlockers && (
              <select
                aria-label="Filter by assignee"
                value={assignedToFilter}
                onChange={(e) => {
                  setAssignedToFilter(e.target.value);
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
                onClick={() => {
                  setSearchInput('');
                  setAppliedSearch('');
                  setStatusFilter('');
                  setSeverityFilter('');
                  setAssignedToFilter('');
                  setRelatedTaskFilter('');
                  setPage(1);
                }}
                className="rounded-xl px-2.5 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Blockers List */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-6">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : blockers.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-semibold text-slate-800">No blockers found</p>
            <p className="mt-1 text-sm text-slate-500">
              {hasFilters
                ? 'Try clearing or adjusting your filters.'
                : isDeveloper
                  ? 'No reported or assigned blockers at the moment.'
                  : 'No technical blockers have been reported yet.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Blocker</th>
                    <th className="px-4 py-3.5">Severity</th>
                    <th className="px-4 py-3.5">Status</th>
                    <th className="px-4 py-3.5">Reported By</th>
                    <th className="px-4 py-3.5">Assigned To</th>
                    <th className="px-4 py-3.5">Knowledge</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {blockers.map((blocker) => {
                    const canEditThis = canManageBlockers || canDeveloperEditBlocker(blocker);
                    const canConvert = canConvertBlocker(blocker);

                    return (
                      <tr key={blocker.documentId} className="hover:bg-slate-50/60">
                        <td className="px-5 py-4 max-w-xs">
                          <button
                            type="button"
                            onClick={() => setSelectedBlocker(blocker)}
                            className="text-left font-semibold text-slate-900 hover:text-blue-600"
                          >
                            {blocker.title}
                          </button>
                          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                            {blocker.description}
                          </p>
                          {blocker.relatedTask && (
                            <p className="mt-1 text-[11px] font-medium text-blue-700">
                              Task: {blocker.relatedTask.title} ({blocker.relatedTask.status})
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          <BlockerSeverityBadge severity={blocker.severity} />
                        </td>
                        <td className="px-4 py-4">
                          <BlockerStatusBadge status={blocker.status} />
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700">
                            <span>{getUserDisplayName(blocker.reportedBy)}</span>
                            {blocker.reportedBy?.blocked && <InactiveBadge />}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          {blocker.assignedTo ? (
                            <div className="flex items-center gap-2">
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[11px] font-semibold text-blue-700">
                                {getUserInitials(blocker.assignedTo)}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-800">
                                <span>{getUserDisplayName(blocker.assignedTo)}</span>
                                {blocker.assignedTo.blocked && <InactiveBadge />}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Unassigned</span>
                          )}
                        </td>
                        <td className="px-4 py-4">
                          {blocker.hasKnowledgeArticle ? (
                            <Link
                              href={getLinkedArticleHref(blocker)}
                              className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                            >
                              Article Linked →
                            </Link>
                          ) : canConvert ? (
                            <button
                              type="button"
                              onClick={() => openConvertModal(blocker)}
                              className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              Save as Article
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedBlocker(blocker)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              View
                            </button>
                            {canEditThis && (
                              <button
                                type="button"
                                onClick={() => openEditModal(blocker)}
                                className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                {canManageBlockers ? 'Manage' : 'Update'}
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
              {blockers.map((blocker) => {
                const canEditThis = canManageBlockers || canDeveloperEditBlocker(blocker);
                const canConvert = canConvertBlocker(blocker);

                return (
                  <div key={blocker.documentId} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedBlocker(blocker)}
                        className="text-left text-sm font-semibold text-slate-900 hover:text-blue-600"
                      >
                        {blocker.title}
                      </button>
                      <BlockerSeverityBadge severity={blocker.severity} />
                    </div>
                    <p className="line-clamp-2 text-xs text-slate-500">{blocker.description}</p>
                    {blocker.relatedTask && (
                      <p className="text-[11px] font-medium text-blue-700">
                        Linked Task: {blocker.relatedTask.title} ({blocker.relatedTask.status})
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <BlockerStatusBadge status={blocker.status} />
                      <div className="flex items-center gap-1.5 text-slate-600">
                        <span>
                          Assigned:{' '}
                          {blocker.assignedTo ? getUserDisplayName(blocker.assignedTo) : 'Unassigned'}
                        </span>
                        {blocker.assignedTo?.blocked && <InactiveBadge />}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div>
                        {blocker.hasKnowledgeArticle ? (
                          <Link
                            href={getLinkedArticleHref(blocker)}
                            className="text-xs font-semibold text-emerald-700 hover:underline"
                          >
                            Article Linked →
                          </Link>
                        ) : (
                          canConvert && (
                            <button
                              type="button"
                              onClick={() => openConvertModal(blocker)}
                              className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700"
                            >
                              Save as Article
                            </button>
                          )
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedBlocker(blocker)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          View
                        </button>
                        {canEditThis && (
                          <button
                            type="button"
                            onClick={() => openEditModal(blocker)}
                            className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700"
                          >
                            {canManageBlockers ? 'Manage' : 'Update'}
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

        {pagination.pageCount > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            <span>
              Page {pagination.page} of {pagination.pageCount} ({pagination.total} blockers)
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

      {/* Blocker Detail Modal */}
      {selectedBlocker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <BlockerStatusBadge status={selectedBlocker.status} />
                  <BlockerSeverityBadge severity={selectedBlocker.severity} />
                </div>
                <h3 className="mt-2.5 text-lg font-semibold text-slate-900">
                  {selectedBlocker.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBlocker(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close blocker details"
              >
                <CloseIcon />
              </button>
            </div>

            <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700 whitespace-pre-wrap">
              {selectedBlocker.description}
            </div>

            {selectedBlocker.resolutionNotes && (
              <div className="mt-3 rounded-xl border border-emerald-200/70 bg-emerald-50/70 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                  Resolution Notes
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-emerald-950">
                  {selectedBlocker.resolutionNotes}
                </p>
              </div>
            )}

            <dl className="mt-5 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-400">Reported By</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                  <span>{getUserDisplayName(selectedBlocker.reportedBy)}</span>
                  {selectedBlocker.reportedBy?.blocked && <InactiveBadge />}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400">Assigned To</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                  <span>
                    {selectedBlocker.assignedTo
                      ? getUserDisplayName(selectedBlocker.assignedTo)
                      : 'Unassigned'}
                  </span>
                  {selectedBlocker.assignedTo?.blocked && <InactiveBadge />}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400">Reported At</dt>
                <dd className="mt-0.5 font-medium text-slate-800">
                  {formatTimestamp(selectedBlocker.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-400">Resolved At</dt>
                <dd className="mt-0.5 font-medium text-slate-800">
                  {formatTimestamp(selectedBlocker.resolvedAt)}
                </dd>
              </div>
              {selectedBlocker.relatedTask && (
                <div className="sm:col-span-2">
                  <dt className="font-medium text-slate-400">Linked Task</dt>
                  <dd className="mt-1 flex flex-wrap items-center gap-2 font-medium text-slate-800">
                    <Link href="/tasks" className="text-blue-600 hover:underline">
                      {selectedBlocker.relatedTask.title}
                    </Link>
                    <TaskStatusBadge status={selectedBlocker.relatedTask.status} />
                  </dd>
                </div>
              )}
            </dl>

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              {canConvertBlocker(selectedBlocker) && (
                <button
                  type="button"
                  onClick={() => openConvertModal(selectedBlocker)}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Save as Knowledge Article
                </button>
              )}
              {(canManageBlockers || canDeveloperEditBlocker(selectedBlocker)) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedBlocker;
                    setSelectedBlocker(null);
                    openEditModal(target);
                  }}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {canManageBlockers ? 'Manage Blocker' : 'Update / Resolve'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedBlocker(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Blocker Modal (Developer Only) */}
      {isDeveloper && reportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Report Technical Blocker</h3>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <CloseIcon />
              </button>
            </div>

            {reportError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {reportError}
              </div>
            )}

            <form onSubmit={handleReportSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="blk-title" className="mb-1 block text-xs font-semibold text-slate-700">
                  Title *
                </label>
                <input
                  id="blk-title"
                  type="text"
                  required
                  value={reportForm.title}
                  onChange={(e) => setReportForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="PostgreSQL connection pool exhaustion under load"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="blk-description"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Description *
                </label>
                <textarea
                  id="blk-description"
                  rows={4}
                  required
                  value={reportForm.description}
                  onChange={(e) => setReportForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Steps to reproduce, error logs, and what is blocked..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="blk-severity"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Severity
                </label>
                <select
                  id="blk-severity"
                  value={reportForm.severity}
                  onChange={(e) =>
                    setReportForm((f) => ({ ...f, severity: e.target.value as BlockerSeverity }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  {BLOCKER_SEVERITIES.map((sev) => (
                    <option key={sev} value={sev}>
                      {sev}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="blk-related-task"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Related Assigned Task (Optional)
                </label>
                <select
                  id="blk-related-task"
                  value={reportForm.relatedTaskId}
                  onChange={(e) =>
                    setReportForm((f) => ({ ...f, relatedTaskId: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="">None (Standalone Blocker)</option>
                  {availableTasks.map((t) => (
                    <option key={t.documentId} value={t.documentId}>
                      {t.title} ({t.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  disabled={reportSubmitting}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reportSubmitting}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400"
                >
                  {reportSubmitting ? 'Submitting...' : 'Submit Blocker'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage / Resolve Blocker Modal */}
      {editingBlocker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {canManageBlockers ? 'Manage Blocker' : 'Update & Resolve Blocker'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingBlocker(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <CloseIcon />
              </button>
            </div>

            {editError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {editError}
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              {canManageBlockers && (
                <>
                  <div>
                    <label
                      htmlFor="edit-blk-title"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Title *
                    </label>
                    <input
                      id="edit-blk-title"
                      type="text"
                      required
                      value={editForm.title}
                      onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="edit-blk-desc"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Description *
                    </label>
                    <textarea
                      id="edit-blk-desc"
                      rows={3}
                      required
                      value={editForm.description}
                      onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {canManageBlockers && (
                  <div>
                    <label
                      htmlFor="edit-blk-severity"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Severity
                    </label>
                    <select
                      id="edit-blk-severity"
                      value={editForm.severity}
                      onChange={(e) =>
                        setEditForm((f) => ({ ...f, severity: e.target.value as BlockerSeverity }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                    >
                      {BLOCKER_SEVERITIES.map((sev) => (
                        <option key={sev} value={sev}>
                          {sev}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="edit-blk-status"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Status
                  </label>
                  <select
                    id="edit-blk-status"
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, status: e.target.value as BlockerStatus }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                  >
                    {BLOCKER_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {canManageBlockers && (
                <div>
                  <label
                    htmlFor="edit-blk-assignee"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Assign To (Active Members Only)
                  </label>
                  {editingBlocker.assignedTo?.blocked && (
                    <p className="mb-1.5 text-[11px] text-amber-700">
                      Currently assigned to inactive user ({getUserDisplayName(editingBlocker.assignedTo)}).
                      Select an active member to reassign, or leave unchanged to preserve historical record.
                    </p>
                  )}
                  <select
                    id="edit-blk-assignee"
                    value={editForm.assignedToId}
                    onChange={(e) => setEditForm((f) => ({ ...f, assignedToId: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">
                      {editingBlocker.assignedTo?.blocked
                        ? 'Keep current inactive assignee (or choose active)'
                        : 'Unassigned'}
                    </option>
                    {activeMembers.map((member) => (
                      <option key={member.id} value={String(member.id)}>
                        {getUserDisplayName(member)} ({member.role?.name})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {canManageBlockers && (
                <div>
                  <label
                    htmlFor="edit-blk-related-task"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Related Task (Optional)
                  </label>
                  <select
                    id="edit-blk-related-task"
                    value={editForm.relatedTaskId}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, relatedTaskId: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">None</option>
                    {editingBlocker.relatedTask &&
                      !availableTasks.some(
                        (t) => t.documentId === editingBlocker.relatedTask?.documentId
                      ) && (
                        <option value={editingBlocker.relatedTask.documentId}>
                          {editingBlocker.relatedTask.title} ({editingBlocker.relatedTask.status})
                        </option>
                      )}
                    {availableTasks.map((t) => (
                      <option key={t.documentId} value={t.documentId}>
                        {t.title} ({t.status})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="edit-blk-notes"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Resolution Notes {editForm.status === 'Resolved' ? '*' : '(Optional)'}
                </label>
                <textarea
                  id="edit-blk-notes"
                  rows={3}
                  value={editForm.resolutionNotes}
                  onChange={(e) => setEditForm((f) => ({ ...f, resolutionNotes: e.target.value }))}
                  placeholder="Describe the root cause and fix (required when status is Resolved)..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBlocker(null)}
                  disabled={editSubmitting}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400"
                >
                  {editSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Save Blocker as Knowledge Article Modal */}
      {convertingBlocker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Save Resolution as Knowledge Article
                </h3>
                <p className="text-xs text-slate-500">
                  Linked to blocker: {convertingBlocker.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConvertingBlocker(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <CloseIcon />
              </button>
            </div>

            {convertError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {convertError}
              </div>
            )}

            <form onSubmit={handleConvertSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="conv-title"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Article Title *
                </label>
                <input
                  id="conv-title"
                  type="text"
                  required
                  value={convertForm.title}
                  onChange={(e) => setConvertForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="conv-category"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Category *
                  </label>
                  <select
                    id="conv-category"
                    value={convertForm.category}
                    onChange={(e) =>
                      setConvertForm((f) => ({
                        ...f,
                        category: e.target.value as KnowledgeCategory,
                      }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                  >
                    {KNOWLEDGE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="conv-url"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Source URL (Optional)
                  </label>
                  <input
                    id="conv-url"
                    type="url"
                    value={convertForm.sourceUrl}
                    onChange={(e) => setConvertForm((f) => ({ ...f, sourceUrl: e.target.value }))}
                    placeholder="https://docs.example.com/..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="conv-summary"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Summary *
                </label>
                <textarea
                  id="conv-summary"
                  rows={2}
                  required
                  value={convertForm.summary}
                  onChange={(e) => setConvertForm((f) => ({ ...f, summary: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="conv-content"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Detailed Content *
                </label>
                <textarea
                  id="conv-content"
                  rows={5}
                  required
                  value={convertForm.content}
                  onChange={(e) => setConvertForm((f) => ({ ...f, content: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConvertingBlocker(null)}
                  disabled={convertSubmitting}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={convertSubmitting}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:bg-indigo-400"
                >
                  {convertSubmitting ? 'Saving...' : 'Save to Knowledge Library'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
