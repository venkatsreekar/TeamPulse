'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  formatCalendarDate,
  formatTimestamp,
  getAsiaKolkataTodayString,
  getUserDisplayName,
  getUserInitials,
} from '@/lib/format';
import type {
  BlockerSeverity,
  DailyUpdateSummary,
  PaginationMeta,
  SanitizedUser,
  StandupComplianceSummary,
} from '@/types/teampulse';
import { BlockerStatusBadge, InactiveBadge } from './Badges';
import { CloseIcon, PlusIcon, RefreshIcon } from './Icons';

interface DailyUpdatesViewProps {
  user: SanitizedUser;
}

interface DailyUpdateFormState {
  date: string;
  yesterday: string;
  today: string;
  hasBlockers: boolean;
  blockerDetails: string;
  createBlockerAlso: boolean;
  blockerTitle: string;
  blockerSeverity: BlockerSeverity;
}

const BLOCKER_SEVERITIES: BlockerSeverity[] = ['Low', 'Medium', 'High'];

/**
 * Builds a valid 2-200 char Blocker title from an optional user title or standup blocker details.
 */
function buildStandupBlockerTitle(rawTitle: string, details: string, date: string): string {
  const custom = rawTitle.trim();
  if (custom.length >= 2) {
    return custom.slice(0, 200);
  }
  const firstLine =
    details
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? '';
  if (firstLine.length >= 2) {
    const clean = firstLine.length > 90 ? `${firstLine.slice(0, 87)}...` : firstLine;
    return clean;
  }
  return `Standup Blocker (${date})`;
}

export default function DailyUpdatesView({ user }: DailyUpdatesViewProps) {
  const router = useRouter();
  const isDeveloper = user.role?.name === 'Developer';
  const isTeamViewer = user.role?.name === 'Admin' || user.role?.name === 'Team Lead';
  const kolkataToday = getAsiaKolkataTodayString();

  const [updates, setUpdates] = useState<DailyUpdateSummary[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 15,
    pageCount: 1,
    total: 0,
  });
  const [members, setMembers] = useState<SanitizedUser[]>([]);
  const [standupCompliance, setStandupCompliance] = useState<StandupComplianceSummary | null>(null);

  // Filters
  const [dateFilter, setDateFilter] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [page, setPage] = useState(1);

  // UI state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    message: string;
    showBlockersLink?: boolean;
  } | null>(null);
  const [promotingDocId, setPromotingDocId] = useState<string | null>(null);
  const [promotedDocIds, setPromotedDocIds] = useState<Record<string, boolean>>({});

  // Create / Edit modal state (Developer only)
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingUpdate, setEditingUpdate] = useState<DailyUpdateSummary | null>(null);
  const [form, setForm] = useState<DailyUpdateFormState>({
    date: kolkataToday,
    yesterday: '',
    today: '',
    hasBlockers: false,
    blockerDetails: '',
    createBlockerAlso: true,
    blockerTitle: '',
    blockerSeverity: 'Medium',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateConflictUpdate, setDuplicateConflictUpdate] =
    useState<DailyUpdateSummary | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', '15');
    if (dateFilter) params.set('date', dateFilter);
    if (isTeamViewer && userFilter) params.set('user', userFilter);
    return params.toString();
  }, [page, dateFilter, isTeamViewer, userFilter]);

  const loadUpdates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/daily-updates?${buildQuery()}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load daily updates.');
        return;
      }
      setUpdates(Array.isArray(json.data) ? json.data : []);
      if (json.meta?.pagination) {
        setPagination(json.meta.pagination);
      }
      if (json.meta?.standupCompliance) {
        setStandupCompliance(json.meta.standupCompliance as StandupComplianceSummary);
      }
    } catch {
      setError('Unable to reach server while fetching daily updates.');
    } finally {
      setLoading(false);
    }
  }, [buildQuery, router]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/daily-updates?${buildQuery()}`, { cache: 'no-store' });
        if (cancelled) return;
        if (res.status === 401) {
          router.replace('/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error || 'Failed to load daily updates.');
          return;
        }
        setError(null);
        setUpdates(Array.isArray(json.data) ? json.data : []);
        if (json.meta?.pagination) {
          setPagination(json.meta.pagination);
        }
        if (json.meta?.standupCompliance) {
          setStandupCompliance(json.meta.standupCompliance as StandupComplianceSummary);
        }
      } catch {
        if (!cancelled) {
          setError('Unable to reach server while fetching daily updates.');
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
    if (!isTeamViewer) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/team-members?role=Developer&pageSize=100', {
          cache: 'no-store',
        });
        if (!cancelled && res.ok) {
          const json = await res.json().catch(() => ({}));
          if (!cancelled) {
            setMembers(Array.isArray(json.data) ? json.data : []);
          }
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isTeamViewer]);

  function openCreateModal() {
    setFormMode('create');
    setEditingUpdate(null);
    setDuplicateConflictUpdate(null);
    setFormError(null);
    setForm({
      date: getAsiaKolkataTodayString(),
      yesterday: '',
      today: '',
      hasBlockers: false,
      blockerDetails: '',
      createBlockerAlso: true,
      blockerTitle: '',
      blockerSeverity: 'Medium',
    });
  }

  function openEditModal(item: DailyUpdateSummary) {
    setFormMode('edit');
    setEditingUpdate(item);
    setDuplicateConflictUpdate(null);
    setFormError(null);
    setForm({
      date: item.date,
      yesterday: item.yesterday,
      today: item.today,
      hasBlockers: Boolean(item.hasBlockers),
      blockerDetails: item.blockerDetails ?? '',
      createBlockerAlso: !item.hasBlockers && !item.linkedBlocker,
      blockerTitle: '',
      blockerSeverity: 'Medium',
    });
  }

  function closeModal() {
    setFormMode(null);
    setEditingUpdate(null);
    setDuplicateConflictUpdate(null);
    setFormError(null);
  }

  async function raiseFormalBlocker(params: {
    title: string;
    description: string;
    severity: BlockerSeverity;
  }): Promise<{ ok: boolean; blockerDocId?: string; unauthorized?: boolean; error?: string }> {
    try {
      const res = await fetch('/api/blockers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: params }),
      });
      if (res.status === 401) {
        return { ok: false, unauthorized: true };
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: json.error || 'Failed to raise blocker on Blockers board.' };
      }
      return { ok: true, blockerDocId: json?.data?.documentId };
    } catch {
      return { ok: false, error: 'Unable to reach server while raising formal blocker.' };
    }
  }

  async function persistLinkedBlocker(updateDocId: string, blockerDocId: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/daily-updates/${encodeURIComponent(updateDocId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { linkedBlocker: blockerDocId } }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function handlePromoteUpdateBlocker(item: DailyUpdateSummary) {
    if (!isDeveloper || !item.hasBlockers || !item.blockerDetails?.trim() || item.linkedBlocker) {
      return;
    }
    setPromotingDocId(item.documentId);
    setError(null);
    setFeedback(null);

    const description = item.blockerDetails.trim();
    const title = buildStandupBlockerTitle('', description, item.date);
    const result = await raiseFormalBlocker({
      title,
      description,
      severity: 'Medium',
    });

    if (result.unauthorized) {
      setPromotingDocId(null);
      router.replace('/login');
      router.refresh();
      return;
    }
    if (!result.ok || !result.blockerDocId) {
      setPromotingDocId(null);
      setError(result.error || 'Failed to raise blocker.');
      return;
    }

    await persistLinkedBlocker(item.documentId, result.blockerDocId);
    setPromotedDocIds((prev) => ({ ...prev, [item.documentId]: true }));
    setPromotingDocId(null);
    setFeedback({
      message: `Raised "${title}" on the Blockers board and linked it permanently to this standup.`,
      showBlockersLink: true,
    });
    await loadUpdates();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setDuplicateConflictUpdate(null);

    const yesterday = form.yesterday.trim();
    const today = form.today.trim();
    const blockerDetails = form.blockerDetails.trim();

    if (!form.date || !/^\d{4}-\d{2}-\d{2}$/.test(form.date)) {
      setFormError('Please enter a valid date (YYYY-MM-DD).');
      return;
    }
    if (!yesterday) {
      setFormError('Please describe what you worked on yesterday.');
      return;
    }
    if (!today) {
      setFormError('Please describe what you plan to work on today.');
      return;
    }
    if (form.hasBlockers && !blockerDetails) {
      setFormError('Please provide blocker details when "Facing blockers" is checked.');
      return;
    }

    setSubmitting(true);
    try {
      const url =
        formMode === 'create'
          ? '/api/daily-updates'
          : `/api/daily-updates/${encodeURIComponent(editingUpdate!.documentId)}`;
      const method = formMode === 'create' ? 'POST' : 'PUT';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: {
            date: form.date,
            yesterday,
            today,
            hasBlockers: form.hasBlockers,
            blockerDetails: form.hasBlockers ? blockerDetails : null,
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
        setFormError(
          json.error ||
            `A daily update for ${formatCalendarDate(form.date)} already exists.`
        );
        // Locate the existing record so the user can open & edit it directly
        const existingRes = await fetch(
          `/api/daily-updates?date=${encodeURIComponent(form.date)}&pageSize=1`,
          { cache: 'no-store' }
        );
        if (existingRes.ok) {
          const existingJson = await existingRes.json().catch(() => ({}));
          const found = Array.isArray(existingJson.data) ? existingJson.data[0] : null;
          if (found) {
            setDuplicateConflictUpdate(found);
          }
        }
        return;
      }

      if (!res.ok) {
        setFormError(json.error || 'Failed to save daily update.');
        return;
      }

      let blockerWarning: string | null = null;
      let raisedBlockerTitle: string | null = null;

      if (form.hasBlockers && form.createBlockerAlso && !editingUpdate?.linkedBlocker) {
        const blockerTitle = buildStandupBlockerTitle(
          form.blockerTitle,
          blockerDetails,
          form.date
        );
        const blockerRes = await raiseFormalBlocker({
          title: blockerTitle,
          description: blockerDetails,
          severity: form.blockerSeverity,
        });
        if (blockerRes.unauthorized) {
          router.replace('/login');
          router.refresh();
          return;
        }
        if (blockerRes.ok && blockerRes.blockerDocId) {
          raisedBlockerTitle = blockerTitle;
          if (json?.data?.documentId) {
            await persistLinkedBlocker(json.data.documentId, blockerRes.blockerDocId);
            setPromotedDocIds((prev) => ({ ...prev, [json.data.documentId]: true }));
          }
        } else {
          blockerWarning = blockerRes.error || 'Daily update saved, but blocker creation failed.';
        }
      }

      closeModal();
      const baseMsg =
        formMode === 'create'
          ? `Daily update submitted for ${formatCalendarDate(form.date)}.`
          : `Daily update updated for ${formatCalendarDate(form.date)}.`;
      if (raisedBlockerTitle) {
        setFeedback({
          message: `${baseMsg} Formal blocker "${raisedBlockerTitle}" raised on Blockers board.`,
          showBlockersLink: true,
        });
      } else {
        setFeedback({ message: baseMsg });
        if (blockerWarning) {
          setError(blockerWarning);
        }
      }
      await loadUpdates();
    } catch {
      setFormError('Unable to reach server while saving daily update.');
    } finally {
      setSubmitting(false);
    }
  }

  const hasFilters = Boolean(dateFilter || userFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {isDeveloper ? 'My Daily Updates' : 'Team Daily Standup Feed'}
          </h2>
          <p className="text-xs text-slate-500">
            {isDeveloper
              ? `One standup update per calendar day in Asia/Kolkata (Today: ${formatCalendarDate(kolkataToday)}).`
              : 'Read-only team-wide daily standup updates (Asia/Kolkata calendar dates).'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadUpdates}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {isDeveloper && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <PlusIcon className="h-4 w-4" />
              Submit Daily Update
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <div className="flex flex-wrap items-center gap-3">
            <span>{feedback.message}</span>
            {feedback.showBlockersLink && (
              <Link
                href="/blockers"
                className="font-semibold text-emerald-900 underline hover:text-emerald-700"
              >
                View in Blockers →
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
            onClick={loadUpdates}
            className="text-xs font-semibold text-rose-800 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Admin / Team Lead Standup Compliance Banner */}
      {isTeamViewer && standupCompliance && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Today&apos;s Standup Compliance ({formatCalendarDate(standupCompliance.date)} IST)
                </h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    standupCompliance.missingDevelopers.length === 0
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {standupCompliance.submittedTodayCount}/{standupCompliance.expectedDevelopers}{' '}
                  Submitted
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {standupCompliance.expectedDevelopers === 0
                  ? 'No active developers are currently assigned.'
                  : standupCompliance.missingDevelopers.length === 0
                    ? 'Every active developer has submitted their standup update today.'
                    : `Pending standup from ${standupCompliance.missingDevelopers.length} active developer${
                        standupCompliance.missingDevelopers.length > 1 ? 's' : ''
                      }:`}
              </p>
            </div>
          </div>

          {standupCompliance.missingDevelopers.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {standupCompliance.missingDevelopers.map((dev) => (
                <div
                  key={dev.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-xs"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-[10px] font-semibold text-amber-800">
                    {getUserInitials(dev)}
                  </span>
                  <span className="font-medium text-slate-900">{getUserDisplayName(dev)}</span>
                  <span className="text-[11px] text-amber-700">Pending</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="filter-date" className="text-xs font-medium text-slate-600">
              Date:
            </label>
            <input
              id="filter-date"
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {isTeamViewer && (
            <div className="flex items-center gap-2">
              <label htmlFor="filter-member" className="text-xs font-medium text-slate-600">
                Developer:
              </label>
              <select
                id="filter-member"
                value={userFilter}
                onChange={(e) => {
                  setUserFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="">All Developers</option>
                {members.map((member) => (
                  <option key={member.id} value={String(member.id)}>
                    {getUserDisplayName(member)}
                    {member.blocked ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setDateFilter('');
                setUserFilter('');
                setPage(1);
              }}
              className="rounded-xl px-2.5 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Updates Feed */}
      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-2xl border border-slate-200/70 bg-white p-5"
            />
          ))}
        </div>
      ) : updates.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-12 text-center shadow-xs">
          <p className="text-base font-semibold text-slate-800">No daily updates found</p>
          <p className="mt-1 text-sm text-slate-500">
            {hasFilters
              ? 'No updates match your active date or developer filter.'
              : isDeveloper
                ? 'Submit your first standup update for today.'
                : 'No developers have submitted daily updates yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {updates.map((update) => {
            const canEdit = isDeveloper && Number(update.user?.id) === Number(user.id);
            return (
              <article
                key={update.documentId}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                      {getUserInitials(update.user)}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {getUserDisplayName(update.user)}
                        </span>
                        {update.user?.blocked && <InactiveBadge />}
                      </div>
                      <p className="text-xs text-slate-500">
                        {update.user?.teamProfile?.designation || update.user?.email} ·{' '}
                        <span className="font-medium text-slate-700">
                          {formatCalendarDate(update.date)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {update.hasBlockers ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                        Facing Blockers
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        On Track
                      </span>
                    )}

                    {canEdit &&
                      update.hasBlockers &&
                      update.blockerDetails &&
                      !update.linkedBlocker && (
                        <button
                          type="button"
                          disabled={
                            promotingDocId === update.documentId ||
                            Boolean(promotedDocIds[update.documentId])
                          }
                          onClick={() => handlePromoteUpdateBlocker(update)}
                          className="rounded-lg bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                        >
                          {promotedDocIds[update.documentId]
                            ? 'Raised in Blockers'
                            : promotingDocId === update.documentId
                              ? 'Raising...'
                              : 'Raise in Blockers'}
                        </button>
                      )}

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditModal(update)}
                        className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        Edit
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="rounded-xl bg-slate-50/80 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Worked On Yesterday
                    </p>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-800">
                      {update.yesterday}
                    </p>
                  </div>

                  <div className="rounded-xl bg-blue-50/40 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-500">
                      Planned For Today
                    </p>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-800">
                      {update.today}
                    </p>
                  </div>
                </div>

                    {update.hasBlockers && update.blockerDetails && (
                  <div className="mt-3 rounded-xl border border-rose-200/70 bg-rose-50/60 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-600">
                      Standup Blocker Summary
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm text-rose-900">
                      {update.blockerDetails}
                    </p>
                    {update.linkedBlocker && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200/70 bg-white/90 px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-700">Tracked Blocker:</span>
                          <span className="font-medium text-slate-900">
                            {update.linkedBlocker.title}
                          </span>
                          <BlockerStatusBadge status={update.linkedBlocker.status} />
                        </div>
                        <Link
                          href="/blockers"
                          className="font-semibold text-blue-600 hover:underline"
                        >
                          Open Blockers →
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                <p className="mt-3 text-[11px] text-slate-400">
                  Updated {formatTimestamp(update.updatedAt || update.createdAt)} IST
                </p>
              </article>
            );
          })}
        </div>
      )}

      {pagination.pageCount > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-5 py-3 text-xs text-slate-500">
          <span>
            Page {pagination.page} of {pagination.pageCount} ({pagination.total} updates)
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

      {/* Developer Create / Edit Modal */}
      {isDeveloper && formMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {formMode === 'create' ? 'Submit Daily Update' : 'Edit Daily Update'}
                </h3>
                <p className="text-xs text-slate-500">
                  Calendar date uses Asia/Kolkata timezone.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <CloseIcon />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700"
              >
                <p className="font-medium">{formError}</p>
                {duplicateConflictUpdate && (
                  <button
                    type="button"
                    onClick={() => openEditModal(duplicateConflictUpdate)}
                    className="mt-2 inline-flex rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                  >
                    Open &amp; Edit Existing Update
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="du-date" className="mb-1 block text-xs font-semibold text-slate-700">
                  Standup Date (Asia/Kolkata) *
                </label>
                <input
                  id="du-date"
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="du-yesterday"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  What did you work on yesterday? *
                </label>
                <textarea
                  id="du-yesterday"
                  rows={3}
                  required
                  value={form.yesterday}
                  onChange={(e) => setForm((f) => ({ ...f, yesterday: e.target.value }))}
                  placeholder="Completed API routes and verified validation..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="du-today" className="mb-1 block text-xs font-semibold text-slate-700">
                  What will you work on today? *
                </label>
                <textarea
                  id="du-today"
                  rows={3}
                  required
                  value={form.today}
                  onChange={(e) => setForm((f) => ({ ...f, today: e.target.value }))}
                  placeholder="Implementing UI views and running integration checks..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.hasBlockers}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, hasBlockers: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Are you facing any blockers?</span>
                </label>

                {form.hasBlockers && (
                  <div className="mt-3 space-y-3">
                    <div>
                      <label
                        htmlFor="du-blocker-details"
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Blocker Details *
                      </label>
                      <textarea
                        id="du-blocker-details"
                        rows={2}
                        required
                        value={form.blockerDetails}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, blockerDetails: e.target.value }))
                        }
                        placeholder="Describe what is blocking your progress..."
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    {editingUpdate?.linkedBlocker ? (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
                        <span className="font-semibold">Linked Blocker:</span>{' '}
                        {editingUpdate.linkedBlocker.title} ({editingUpdate.linkedBlocker.status})
                      </div>
                    ) : (
                      <div className="rounded-lg border border-slate-200/80 bg-white p-3">
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={form.createBlockerAlso}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, createBlockerAlso: e.target.checked }))
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span>Also raise on the Blockers board (visible to Team Lead &amp; Admin)</span>
                        </label>

                        {form.createBlockerAlso && (
                          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                            <div className="sm:col-span-2">
                              <label
                                htmlFor="du-blocker-title"
                                className="mb-1 block text-[11px] font-medium text-slate-600"
                              >
                                Blocker Title (optional)
                              </label>
                              <input
                                id="du-blocker-title"
                                type="text"
                                value={form.blockerTitle}
                                onChange={(e) =>
                                  setForm((f) => ({ ...f, blockerTitle: e.target.value }))
                                }
                                placeholder="Defaults to blocker summary..."
                                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="du-blocker-severity"
                                className="mb-1 block text-[11px] font-medium text-slate-600"
                              >
                                Severity
                              </label>
                              <select
                                id="du-blocker-severity"
                                value={form.blockerSeverity}
                                onChange={(e) =>
                                  setForm((f) => ({
                                    ...f,
                                    blockerSeverity: e.target.value as BlockerSeverity,
                                  }))
                                }
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                              >
                                {BLOCKER_SEVERITIES.map((sev) => (
                                  <option key={sev} value={sev}>
                                    {sev}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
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
                      ? 'Submit Update'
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
