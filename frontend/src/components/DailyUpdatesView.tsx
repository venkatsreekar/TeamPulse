'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  formatCalendarDate,
  formatTimestamp,
  getAsiaKolkataTodayString,
  getUserDisplayName,
  getUserInitials,
} from '@/lib/format';
import type { DailyUpdateSummary, PaginationMeta, SanitizedUser } from '@/types/teampulse';
import { InactiveBadge } from './Badges';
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

  // Filters
  const [dateFilter, setDateFilter] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [page, setPage] = useState(1);

  // UI state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create / Edit modal state (Developer only)
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editingUpdate, setEditingUpdate] = useState<DailyUpdateSummary | null>(null);
  const [form, setForm] = useState<DailyUpdateFormState>({
    date: kolkataToday,
    yesterday: '',
    today: '',
    hasBlockers: false,
    blockerDetails: '',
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
    });
  }

  function closeModal() {
    setFormMode(null);
    setEditingUpdate(null);
    setDuplicateConflictUpdate(null);
    setFormError(null);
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

      closeModal();
      setFeedback(
        formMode === 'create'
          ? `Daily update submitted for ${formatCalendarDate(form.date)}.`
          : `Daily update updated for ${formatCalendarDate(form.date)}.`
      );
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
            onClick={loadUpdates}
            className="text-xs font-semibold text-rose-800 hover:underline"
          >
            Retry
          </button>
        </div>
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
                  <div className="mt-3">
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
                      placeholder="Summary for standup (also report formal technical blockers on the Blockers screen)..."
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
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
