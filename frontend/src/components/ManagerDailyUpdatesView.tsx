'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type {
  ManagerRosterRow,
  PlanItemOutcome,
  ProjectSummary,
  WeeklySummaryData,
} from '@/types/teampulse';

interface CompanyNowMeta {
  todayDate: string;
  hhmm: string;
  timeZone: string;
  morningDeadline: string;
  eodDeadline: string;
}

interface RosterOverview {
  totalResources: number;
  morningSubmittedCount: number;
  eodSubmittedCount: number;
  completedItemsCount: number;
  blockedItemsCount: number;
  missingSubmissionsCount: number;
}

interface HistoryEntry {
  recordType: 'DAILY_PLAN' | 'LEGACY_DAILY_LOG';
  documentId: string;
  workingDate: string;
  resourceMembership?: {
    documentId: string;
    displayName: string;
  } | null;
  morningStatus?: string | null;
  morningSubmittedAt?: string | null;
  eodStatus?: string | null;
  eodSubmittedAt?: string | null;
  revisionCount?: number;
  itemsCount?: number;
  items?: Array<{
    documentId: string;
    plannedWork: string;
    outcome: PlanItemOutcome;
    project?: { documentId: string; name: string; projectKey: string } | null;
  }>;
  project?: { documentId: string; name: string; projectKey: string } | null;
  completedWork?: string | null;
  plannedWork?: string | null;
  status?: string | null;
  submittedAt?: string | null;
}

function morningBadge(status: string, onTime?: boolean | null) {
  if (status === 'SUBMITTED') {
    return onTime === false
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  return 'bg-amber-50 text-amber-700 border-amber-200';
}

function eodBadge(status: string) {
  switch (status) {
    case 'SUBMITTED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'OVERDUE':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'AWAITING':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'NOT_DUE':
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function outcomeBadge(outcome: PlanItemOutcome | 'MIXED' | 'NOT_REPORTED') {
  switch (outcome) {
    case 'COMPLETED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'IN_PROGRESS':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'BLOCKED':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'MIXED':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'NOT_STARTED':
    case 'NOT_REPORTED':
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

function formatTime(iso?: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function ManagerDailyUpdatesView({
  initialProjectFilter = '',
}: {
  initialProjectFilter?: string;
}) {
  const [activeTab, setActiveTab] = useState<'roster' | 'weekly' | 'history'>('roster');

  // Roster state
  const [workingDate, setWorkingDate] = useState('');
  const [companyNow, setCompanyNow] = useState<CompanyNowMeta | null>(null);
  const [rows, setRows] = useState<ManagerRosterRow[]>([]);
  const [overview, setOverview] = useState<RosterOverview | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [loadingRoster, setLoadingRoster] = useState(true);
  const [rosterError, setRosterError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState(initialProjectFilter);
  const [morningFilter, setMorningFilter] = useState('');
  const [eodFilter, setEodFilter] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'missing' | 'blocked'>('name');

  // Weekly Summary state
  const [weekStart, setWeekStart] = useState('');
  const [weeklyData, setWeeklyData] = useState<WeeklySummaryData | null>(null);
  const [loadingWeekly, setLoadingWeekly] = useState(false);
  const [weeklyError, setWeeklyError] = useState<string | null>(null);

  // History state
  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/projects', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((json) => {
        if (Array.isArray(json.data)) setProjects(json.data);
      })
      .catch(() => {});
  }, []);

  const loadRoster = useCallback(async () => {
    setLoadingRoster(true);
    setRosterError(null);
    try {
      const qs = new URLSearchParams();
      if (workingDate) qs.set('date', workingDate);
      if (search.trim()) qs.set('search', search.trim());
      if (projectFilter) qs.set('project', projectFilter);
      if (morningFilter) qs.set('morningStatus', morningFilter);
      if (eodFilter) qs.set('eodStatus', eodFilter);
      if (outcomeFilter) qs.set('outcome', outcomeFilter);
      if (sortBy) qs.set('sortBy', sortBy);

      const res = await fetch(`/api/v2/daily-plans/roster?${qs.toString()}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRosterError(json.error || 'Failed to load Daily Roster');
        return;
      }
      setRows(Array.isArray(json.data) ? json.data : []);
      setOverview(json.meta?.overview ?? null);
      if (json.meta?.companyNow) setCompanyNow(json.meta.companyNow);
      if (!workingDate && json.meta?.workingDate) {
        setWorkingDate(json.meta.workingDate);
      }
    } catch {
      setRosterError('Failed to load Daily Roster');
    } finally {
      setLoadingRoster(false);
    }
  }, [workingDate, search, projectFilter, morningFilter, eodFilter, outcomeFilter, sortBy]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadRoster();
    });
    return () => {
      cancelled = true;
    };
  }, [loadRoster]);

  const loadWeekly = useCallback(async () => {
    setLoadingWeekly(true);
    setWeeklyError(null);
    try {
      const qs = new URLSearchParams();
      if (weekStart) qs.set('weekStart', weekStart);
      const res = await fetch(`/api/v2/daily-plans/weekly-summary?${qs.toString()}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setWeeklyError(json.error || 'Failed to load Weekly Summary');
        return;
      }
      setWeeklyData(json.data ?? null);
      if (!weekStart && json.data?.weekStart) {
        setWeekStart(json.data.weekStart);
      }
    } catch {
      setWeeklyError('Failed to load Weekly Summary');
    } finally {
      setLoadingWeekly(false);
    }
  }, [weekStart]);

  useEffect(() => {
    if (activeTab !== 'weekly') return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadWeekly();
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, loadWeekly]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const res = await fetch('/api/v2/daily-plans/history', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHistoryError(json.error || 'Failed to load Submission History');
        return;
      }
      setHistoryEntries(Array.isArray(json.data) ? json.data : []);
    } catch {
      setHistoryError('Failed to load Submission History');
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'history') return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadHistory();
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, loadHistory]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return historyEntries;
    return historyEntries.filter((entry) => {
      const resName = (entry.resourceMembership?.displayName || '').toLowerCase();
      const dateStr = (entry.workingDate || '').toLowerCase();
      const projStr = (entry.project?.name || '').toLowerCase();
      const itemMatch = (entry.items || []).some(
        (it) =>
          (it.plannedWork || '').toLowerCase().includes(q) ||
          (it.project?.name || '').toLowerCase().includes(q)
      );
      return (
        resName.includes(q) ||
        dateStr.includes(q) ||
        projStr.includes(q) ||
        (entry.completedWork || '').toLowerCase().includes(q) ||
        (entry.plannedWork || '').toLowerCase().includes(q) ||
        itemMatch
      );
    });
  }, [historyEntries, historySearch]);

  function clearFilters() {
    setSearch('');
    setProjectFilter('');
    setMorningFilter('');
    setEodFilter('');
    setOutcomeFilter('');
    setSortBy('name');
  }

  function toggleExpand(docId: string) {
    setExpandedIds((prev) => ({ ...prev, [docId]: !prev[docId] }));
  }

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Daily Updates</h1>
          <p className="text-sm text-slate-600">
            Work plans, end-of-day reports, weekly accountability, and submission history
            {companyNow ? ` · ${companyNow.timeZone}` : ''}.
          </p>
        </div>

        <div className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-xs">
          {(
            [
              { id: 'roster', label: 'Daily Roster' },
              { id: 'weekly', label: 'Weekly Summary' },
              { id: 'history', label: 'Submission History' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === tab.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: DAILY ROSTER */}
      {activeTab === 'roster' && (
        <div className="space-y-4">
          {/* Compact Submission Overview Bar */}
          {overview && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-xs shadow-xs">
              <div>
                <span className="text-slate-500">Work Plans: </span>
                <span className="font-bold text-slate-900">
                  {overview.morningSubmittedCount} / {overview.totalResources}
                </span>
              </div>
              <div>
                <span className="text-slate-500">EOD Reports: </span>
                <span className="font-bold text-slate-900">
                  {overview.eodSubmittedCount} / {overview.totalResources}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Completed Items: </span>
                <span className="font-bold text-emerald-700">{overview.completedItemsCount}</span>
              </div>
              <div>
                <span className="text-slate-500">Blocked Items: </span>
                <span className="font-bold text-rose-700">{overview.blockedItemsCount}</span>
              </div>
              <div>
                <span className="text-slate-500">Missing Submissions: </span>
                <span className="font-bold text-amber-700">{overview.missingSubmissionsCount}</span>
              </div>
              {companyNow && (
                <div className="ml-auto text-[11px] text-slate-500">
                  Deadlines: Work Plan {companyNow.morningDeadline} · EOD {companyNow.eodDeadline}
                </div>
              )}
            </div>
          )}

          {/* Filters */}
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              <div>
                <label
                  htmlFor="roster-date"
                  className="mb-1 block text-[11px] font-semibold text-slate-600"
                >
                  Working Date
                </label>
                <input
                  id="roster-date"
                  type="date"
                  value={workingDate}
                  onChange={(e) => setWorkingDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="roster-search"
                  className="mb-1 block text-[11px] font-semibold text-slate-600"
                >
                  Search Resource / Work
                </label>
                <input
                  id="roster-search"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name, email, or plan..."
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="roster-project"
                  className="mb-1 block text-[11px] font-semibold text-slate-600"
                >
                  Project
                </label>
                <select
                  id="roster-project"
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.documentId} value={p.documentId}>
                      {p.projectKey} — {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="roster-morning"
                  className="mb-1 block text-[11px] font-semibold text-slate-600"
                >
                  Work Plan
                </label>
                <select
                  id="roster-morning"
                  value={morningFilter}
                  onChange={(e) => setMorningFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="">All</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="PENDING">Pending</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="roster-eod"
                  className="mb-1 block text-[11px] font-semibold text-slate-600"
                >
                  EOD Report
                </label>
                <select
                  id="roster-eod"
                  value={eodFilter}
                  onChange={(e) => setEodFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="">All</option>
                  <option value="SUBMITTED">Submitted</option>
                  <option value="AWAITING">Awaiting</option>
                  <option value="NOT_DUE">Not Due</option>
                  <option value="OVERDUE">Overdue</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="roster-outcome"
                  className="mb-1 block text-[11px] font-semibold text-slate-600"
                >
                  Work Outcome
                </label>
                <select
                  id="roster-outcome"
                  value={outcomeFilter}
                  onChange={(e) => setOutcomeFilter(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="">All</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="BLOCKED">Blocked</option>
                  <option value="NOT_STARTED">Not Started</option>
                  <option value="MIXED">Mixed</option>
                  <option value="NOT_REPORTED">Not Reported</option>
                </select>
              </div>

              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label
                    htmlFor="roster-sort"
                    className="mb-1 block text-[11px] font-semibold text-slate-600"
                  >
                    Sort
                  </label>
                  <select
                    id="roster-sort"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'name' | 'missing' | 'blocked')}
                    className="w-full rounded-xl border border-slate-200 px-2 py-1.5 text-xs text-slate-900"
                  >
                    <option value="name">Resource Name</option>
                    <option value="missing">Missing First</option>
                    <option value="blocked">Blocked First</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>

          {rosterError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {rosterError}
            </div>
          )}

          {/* One Row Per Resource Table */}
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Resource</th>
                    <th className="px-4 py-3">Assigned Projects</th>
                    <th className="px-4 py-3">Work Plan</th>
                    <th className="px-4 py-3">Planned Work</th>
                    <th className="px-4 py-3">End-of-Day Report</th>
                    <th className="px-4 py-3">Work Outcome</th>
                    <th className="px-4 py-3">Attention</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingRoster ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                        Loading Resource roster...
                      </td>
                    </tr>
                  ) : rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                        No active Resources match your filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => {
                      const resDocId = row.resourceMembership.documentId;
                      const isExpanded = Boolean(expandedIds[resDocId]);
                      const mTime = formatTime(row.morningSubmittedAt);
                      const eTime = formatTime(row.eodSubmittedAt);

                      return (
                        <React.Fragment key={resDocId}>
                          <tr className="hover:bg-slate-50/60">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700">
                                  {(row.resourceMembership.displayName || 'R')
                                    .slice(0, 2)
                                    .toUpperCase()}
                                </div>
                                <div>
                                  <p className="font-semibold text-slate-900">
                                    {row.resourceMembership.displayName}
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    {row.resourceMembership.user?.email || 'Resource'}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3">
                              {row.hasNoAssignment ? (
                                <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-500">
                                  No project assignment
                                </span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {row.assignedProjects.map((p) => (
                                    <span
                                      key={p.documentId}
                                      className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                                    >
                                      {p.projectKey}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>

                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${morningBadge(
                                  row.morningStatus,
                                  row.morningOnTime
                                )}`}
                              >
                                {row.morningStatus}
                              </span>
                              {mTime && (
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {mTime}
                                  {row.morningOnTime === false ? ' (Late)' : ''}
                                </p>
                              )}
                            </td>

                            <td className="max-w-xs px-4 py-3">
                              {row.plannedWorkPreview ? (
                                <div>
                                  <p className="line-clamp-2 text-slate-800">
                                    {row.plannedWorkPreview}
                                  </p>
                                  {row.itemsCount > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleExpand(resDocId)}
                                      className="mt-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                                    >
                                      {isExpanded
                                        ? 'Hide items ▲'
                                        : `${row.itemsCount} work item${row.itemsCount === 1 ? '' : 's'} ▼`}
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400">No plan submitted</span>
                              )}
                            </td>

                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${eodBadge(
                                  row.eodStatus
                                )}`}
                              >
                                {row.eodStatus.replace('_', ' ')}
                              </span>
                              {eTime && (
                                <p className="mt-0.5 text-[11px] text-slate-500">{eTime}</p>
                              )}
                            </td>

                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${outcomeBadge(
                                  row.workOutcome
                                )}`}
                              >
                                {row.workOutcome.replace('_', ' ')}
                              </span>
                            </td>

                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1">
                                {row.blockedCount > 0 && (
                                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                                    {row.blockedCount} Blocked
                                  </span>
                                )}
                                {row.eodStatus === 'OVERDUE' && (
                                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                                    EOD Overdue
                                  </span>
                                )}
                                {row.morningStatus === 'PENDING' && !row.hasNoAssignment && (
                                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                    Missing Plan
                                  </span>
                                )}
                                {row.openFollowUpsCount > 0 && (
                                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                                    {row.openFollowUpsCount} Follow-up
                                  </span>
                                )}
                                {row.blockedCount === 0 &&
                                  row.eodStatus !== 'OVERDUE' &&
                                  (row.morningStatus === 'SUBMITTED' || row.hasNoAssignment) &&
                                  row.openFollowUpsCount === 0 && (
                                    <span className="text-slate-400">—</span>
                                  )}
                              </div>
                            </td>

                            <td className="px-4 py-3 text-right">
                              <Link
                                href={`/manager/daily-updates/resource/${resDocId}?date=${encodeURIComponent(
                                  workingDate || row.workingDate
                                )}`}
                                className="inline-flex rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50"
                              >
                                View Details
                              </Link>
                            </td>
                          </tr>

                          {isExpanded && row.items.length > 0 && (
                            <tr className="bg-slate-50/70">
                              <td colSpan={8} className="px-6 py-3">
                                <div className="space-y-2">
                                  {row.items.map((it, i) => (
                                    <div
                                      key={it.documentId || i}
                                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
                                    >
                                      <div>
                                        <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                          {it.project ? it.project.projectKey : 'Project'}
                                        </span>
                                        <span className="font-medium text-slate-900">
                                          {it.plannedWork}
                                        </span>
                                        {it.blockerDetails && (
                                          <p className="mt-0.5 text-[11px] text-rose-700">
                                            Blocker: {it.blockerDetails}
                                          </p>
                                        )}
                                      </div>
                                      <span
                                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${outcomeBadge(
                                          it.outcome
                                        )}`}
                                      >
                                        {it.outcome.replace('_', ' ')}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WEEKLY SUMMARY */}
      {activeTab === 'weekly' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Weekly Accountability Summary (Monday – Sunday)
              </h2>
              {weeklyData && (
                <p className="text-xs text-slate-500">
                  {weeklyData.weekStart} to {weeklyData.weekEnd} ·{' '}
                  {weeklyData.submissionOverview.workingDaysElapsed} working day(s) elapsed
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="weekly-start" className="text-xs font-semibold text-slate-600">
                Week of
              </label>
              <input
                id="weekly-start"
                type="date"
                value={weekStart}
                onChange={(e) => setWeekStart(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          {weeklyError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {weeklyError}
            </div>
          )}

          {loadingWeekly ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Loading Weekly Summary...
            </div>
          ) : weeklyData ? (
            <>
              {/* Overview Strip */}
              <div className="flex flex-wrap gap-6 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-xs shadow-xs">
                <div>
                  <span className="text-slate-500">Work Plans: </span>
                  <span className="font-bold text-slate-900">
                    {weeklyData.submissionOverview.morningPlansSubmitted}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">EOD Reports: </span>
                  <span className="font-bold text-slate-900">
                    {weeklyData.submissionOverview.eodReportsSubmitted}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Completed Items: </span>
                  <span className="font-bold text-emerald-700">
                    {weeklyData.outcomeOverview.completedItems}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">In Progress: </span>
                  <span className="font-bold text-blue-700">
                    {weeklyData.outcomeOverview.inProgressItems}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Blocked: </span>
                  <span className="font-bold text-rose-700">
                    {weeklyData.outcomeOverview.blockedItems}
                  </span>
                </div>
              </div>

              {/* Resource-wise Breakdown */}
              <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-5 py-3">
                  <h3 className="text-sm font-bold text-slate-900">Resource-Wise Summary</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Resource</th>
                        <th className="px-4 py-2.5">Work Plans</th>
                        <th className="px-4 py-2.5">EOD Reports</th>
                        <th className="px-4 py-2.5">Completed</th>
                        <th className="px-4 py-2.5">Blocked</th>
                        <th className="px-4 py-2.5">Missing Days</th>
                        <th className="px-4 py-2.5 text-right">Profile</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {weeklyData.resourceSummaries.map((r) => (
                        <tr key={r.resourceMembership.documentId}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            {r.resourceMembership.displayName}
                          </td>
                          <td className="px-4 py-2.5">
                            {r.plans.filter((pl) => pl.morningSubmittedAt).length}
                          </td>
                          <td className="px-4 py-2.5">
                            {r.plans.filter((pl) => pl.eodSubmittedAt).length}
                          </td>
                          <td className="px-4 py-2.5 text-emerald-700">{r.completedItems}</td>
                          <td className="px-4 py-2.5 text-rose-700">{r.blockedItems}</td>
                          <td className="px-4 py-2.5 text-amber-700">
                            {r.missingDailySubmissions}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Link
                              href={`/manager/daily-updates/resource/${r.resourceMembership.documentId}`}
                              className="font-semibold text-indigo-600 hover:underline"
                            >
                              Open →
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Project-wise Breakdown */}
              <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 px-5 py-3">
                  <h3 className="text-sm font-bold text-slate-900">Project-Wise Summary</h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Project</th>
                        <th className="px-4 py-2.5">Active Resources</th>
                        <th className="px-4 py-2.5">Planned Items</th>
                        <th className="px-4 py-2.5">Completed</th>
                        <th className="px-4 py-2.5">In Progress</th>
                        <th className="px-4 py-2.5">Blocked</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {weeklyData.projectSummaries.map((p, idx) => (
                        <tr key={p.documentId || idx}>
                          <td className="px-4 py-2.5">
                            {p.documentId ? (
                              <Link
                                href={`/manager/projects/${p.documentId}`}
                                className="font-semibold text-indigo-700 hover:underline"
                              >
                                {p.projectKey} — {p.name}
                              </Link>
                            ) : (
                              <span className="font-semibold text-slate-700">
                                {p.projectKey} — {p.name}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">{p.participatingResourcesCount}</td>
                          <td className="px-4 py-2.5">{p.plannedItems}</td>
                          <td className="px-4 py-2.5 text-emerald-700">{p.completedItems}</td>
                          <td className="px-4 py-2.5 text-blue-700">{p.inProgressItems}</td>
                          <td className="px-4 py-2.5 text-rose-700">{p.blockedItems}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Weekly Blockers */}
              {weeklyData.blockers.length > 0 && (
                <section className="rounded-3xl border border-rose-200 bg-rose-50/40 p-5">
                  <h3 className="text-sm font-bold text-rose-900">
                    Blockers Reported This Week ({weeklyData.blockers.length})
                  </h3>
                  <ul className="mt-3 space-y-2">
                    {weeklyData.blockers.map((b, i) => (
                      <li
                        key={b.itemDocumentId || i}
                        className="rounded-2xl border border-rose-200 bg-white p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {b.resource?.displayName || 'Resource'} · {b.projectKey} ({b.workingDate})
                          </span>
                          {b.resource?.documentId && (
                            <Link
                              href={`/manager/daily-updates/resource/${b.resource.documentId}?date=${b.workingDate}`}
                              className="font-semibold text-indigo-600 hover:underline"
                            >
                              View Resource Day →
                            </Link>
                          )}
                        </div>
                        <p className="mt-1 text-slate-700">{b.plannedWork}</p>
                        {b.blockerDetails && (
                          <p className="mt-1 font-medium text-rose-700">
                            Blocker: {b.blockerDetails}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* TAB 3: SUBMISSION HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Submission History</h2>
              <p className="text-xs text-slate-500">
                Combined history of two-stage Daily Plans and historical Daily Updates.
              </p>
            </div>
            <input
              type="text"
              aria-label="Search submission history"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search resource, project, or date..."
              className="w-64 rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
            />
          </div>

          {historyError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {historyError}
            </div>
          )}

          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Resource</th>
                    <th className="px-4 py-3">Record Type</th>
                    <th className="px-4 py-3">Summary</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingHistory ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Loading submission history...
                      </td>
                    </tr>
                  ) : filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        No historical submissions found.
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map((entry) => (
                      <tr key={`${entry.recordType}-${entry.documentId}`}>
                        <td className="px-4 py-3 font-mono font-medium text-slate-900">
                          {entry.workingDate}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">
                          {entry.resourceMembership?.displayName || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              entry.recordType === 'DAILY_PLAN'
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {entry.recordType === 'DAILY_PLAN' ? 'Two-Stage Plan' : 'Legacy Update'}
                          </span>
                        </td>
                        <td className="max-w-md px-4 py-3 text-slate-700">
                          {entry.recordType === 'DAILY_PLAN'
                            ? (entry.items || []).map((it) => it.plannedWork).join(' • ') || '—'
                            : entry.completedWork || entry.plannedWork || '—'}
                        </td>
                        <td className="px-4 py-3">
                          {entry.recordType === 'DAILY_PLAN'
                            ? `Plan: ${entry.morningStatus} · EOD: ${entry.eodStatus}`
                            : entry.status || 'SUBMITTED'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {entry.resourceMembership?.documentId ? (
                            <Link
                              href={`/manager/daily-updates/resource/${entry.resourceMembership.documentId}?date=${entry.workingDate}`}
                              className="font-semibold text-indigo-600 hover:underline"
                            >
                              View →
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
