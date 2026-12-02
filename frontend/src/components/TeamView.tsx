'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getUserDisplayName, getUserInitials } from '@/lib/format';
import type { AppRoleName, PaginationMeta, SanitizedUser } from '@/types/teampulse';
import { ActiveBadge, InactiveBadge, RoleBadge } from './Badges';
import { CloseIcon, PlusIcon, RefreshIcon, SearchIcon } from './Icons';

interface TeamViewProps {
  user: SanitizedUser;
}

const APP_ROLES: AppRoleName[] = ['Admin', 'Team Lead', 'Developer'];

interface CreateMemberFormState {
  displayName: string;
  email: string;
  initialPassword: string;
  designation: string;
  department: string;
  role: AppRoleName;
}

const EMPTY_CREATE_FORM: CreateMemberFormState = {
  displayName: '',
  email: '',
  initialPassword: '',
  designation: '',
  department: '',
  role: 'Developer',
};

export default function TeamView({ user }: TeamViewProps) {
  const router = useRouter();
  const isAdmin = user.role?.name === 'Admin';

  const [members, setMembers] = useState<SanitizedUser[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 25,
    pageCount: 1,
    total: 0,
  });

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);
  const [page, setPage] = useState(1);

  // UI state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [updatingRoleId, setUpdatingRoleId] = useState<number | null>(null);

  // Create Member modal (Admin only)
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateMemberFormState>(EMPTY_CREATE_FORM);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSubmitting, setCreateSubmitting] = useState(false);

  // Activate / Deactivate confirmation modal (Admin only)
  const [statusChangeTarget, setStatusChangeTarget] = useState<{
    member: SanitizedUser;
    action: 'activate' | 'deactivate';
  } | null>(null);
  const [statusChangeSubmitting, setStatusChangeSubmitting] = useState(false);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', '25');
    if (activeOnly) params.set('activeOnly', 'true');
    if (roleFilter) params.set('role', roleFilter);
    if (appliedSearch) params.set('q', appliedSearch);
    return params.toString();
  }, [page, activeOnly, roleFilter, appliedSearch]);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/team-members?${buildQuery()}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to load team directory.');
        return;
      }
      setMembers(Array.isArray(json.data) ? json.data : []);
      if (json.meta?.pagination) {
        setPagination(json.meta.pagination);
      }
    } catch {
      setError('Unable to reach server while fetching team members.');
    } finally {
      setLoading(false);
    }
  }, [buildQuery, router]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/team-members?${buildQuery()}`, { cache: 'no-store' });
        if (cancelled) return;
        if (res.status === 401) {
          router.replace('/login');
          router.refresh();
          return;
        }
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(json.error || 'Failed to load team directory.');
          return;
        }
        setError(null);
        setMembers(Array.isArray(json.data) ? json.data : []);
        if (json.meta?.pagination) {
          setPagination(json.meta.pagination);
        }
      } catch {
        if (!cancelled) {
          setError('Unable to reach server while fetching team members.');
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

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);

    const displayName = createForm.displayName.trim();
    const email = createForm.email.trim().toLowerCase();
    const initialPassword = createForm.initialPassword;
    const designation = createForm.designation.trim();
    const department = createForm.department.trim();

    if (displayName.length < 2) {
      setCreateError('Display name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setCreateError('Please enter a valid email address.');
      return;
    }
    if (initialPassword.length < 6) {
      setCreateError('Initial password must be at least 6 characters.');
      return;
    }
    if (designation.length < 2) {
      setCreateError('Designation must be at least 2 characters.');
      return;
    }
    if (department.length < 2) {
      setCreateError('Department must be at least 2 characters.');
      return;
    }

    setCreateSubmitting(true);
    try {
      const res = await fetch('/api/team-members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName,
          email,
          initialPassword,
          designation,
          department,
          role: createForm.role,
        }),
      });

      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateError(json.error || 'Failed to create team member.');
        return;
      }

      // Clear password from client state immediately after creation
      setCreateForm(EMPTY_CREATE_FORM);
      setCreateOpen(false);
      setFeedback(
        `Created account for ${displayName} (${email}). Share initial credentials securely offline.`
      );
      await loadMembers();
    } catch {
      setCreateError('Unable to reach server while creating team member.');
    } finally {
      setCreateSubmitting(false);
    }
  }

  async function handleRoleChange(member: SanitizedUser, nextRole: AppRoleName) {
    if (!isAdmin || member.role?.name === nextRole) return;
    setUpdatingRoleId(member.id);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch(`/api/team-members/${member.id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });

      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update role.');
        return;
      }

      setFeedback(`Updated role for ${getUserDisplayName(member)} to ${nextRole}.`);
      await loadMembers();
    } catch {
      setError('Unable to reach server while updating role.');
    } finally {
      setUpdatingRoleId(null);
    }
  }

  async function handleStatusChangeConfirm() {
    if (!isAdmin || !statusChangeTarget) return;
    const { member, action } = statusChangeTarget;
    const isActivating = action === 'activate';
    setStatusChangeSubmitting(true);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch(`/api/team-members/${member.id}/${action}`, {
        method: 'PATCH',
      });

      if (res.status === 401) {
        router.replace('/login');
        router.refresh();
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          json.error || `Failed to ${isActivating ? 'reactivate' : 'deactivate'} account.`
        );
        return;
      }

      const targetName = getUserDisplayName(member);
      setStatusChangeTarget(null);
      setFeedback(
        isActivating
          ? `Reactivated ${targetName}. They can now sign in and receive new assignments.`
          : `Deactivated ${targetName}. Historical records are preserved with an Inactive indicator.`
      );
      await loadMembers();
    } catch {
      setError(
        `Unable to reach server while ${isActivating ? 'reactivating' : 'deactivating'} account.`
      );
    } finally {
      setStatusChangeSubmitting(false);
    }
  }

  const hasFilters = Boolean(appliedSearch || roleFilter || activeOnly);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Team Directory</h2>
          <p className="text-xs text-slate-500">
            {isAdmin
              ? 'View all team members, onboard new accounts, assign roles, or deactivate accounts.'
              : 'View team members, roles, designations, and active status.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadMembers}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshIcon className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setCreateForm(EMPTY_CREATE_FORM);
                setCreateError(null);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <PlusIcon className="h-4 w-4" />
              Add Team Member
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
            onClick={loadMembers}
            className="text-xs font-semibold text-rose-800 hover:underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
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
                placeholder="Search by name, email, designation, or department..."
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

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
            >
              <option value="">All Roles</option>
              {APP_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={(e) => {
                  setActiveOnly(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Active only</span>
            </label>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setAppliedSearch('');
                  setRoleFilter('');
                  setActiveOnly(false);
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

      {/* Team Directory Table / Cards */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-6">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : members.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-base font-semibold text-slate-800">No team members found</p>
            <p className="mt-1 text-sm text-slate-500">
              {hasFilters
                ? 'Try adjusting or clearing your active filters.'
                : 'No team accounts exist yet.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">Member</th>
                    <th className="px-4 py-3.5">Email</th>
                    <th className="px-4 py-3.5">Designation</th>
                    <th className="px-4 py-3.5">Department</th>
                    <th className="px-4 py-3.5">Role</th>
                    <th className="px-4 py-3.5">Status</th>
                    {isAdmin && <th className="px-5 py-3.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((member) => {
                    const isSelf = Number(member.id) === Number(user.id);
                    const isUpdatingRole = updatingRoleId === member.id;
                    return (
                      <tr key={member.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                              {getUserInitials(member)}
                            </div>
                            <span className="font-semibold text-slate-900">
                              {getUserDisplayName(member)}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-xs text-slate-600">{member.email}</td>
                        <td className="px-4 py-4 text-xs text-slate-700">
                          {member.teamProfile?.designation || '—'}
                        </td>
                        <td className="px-4 py-4 text-xs text-slate-700">
                          {member.teamProfile?.department || '—'}
                        </td>
                        <td className="px-4 py-4">
                          {isAdmin ? (
                            <select
                              aria-label={`Role for ${getUserDisplayName(member)}`}
                              value={member.role?.name ?? 'Developer'}
                              disabled={isSelf || isUpdatingRole}
                              onChange={(e) =>
                                handleRoleChange(member, e.target.value as AppRoleName)
                              }
                              title={isSelf ? 'Admin cannot remove their own Admin role' : undefined}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500"
                            >
                              {APP_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <RoleBadge role={member.role?.name} />
                          )}
                        </td>
                        <td className="px-4 py-4">
                          {member.blocked ? <InactiveBadge /> : <ActiveBadge />}
                        </td>
                        {isAdmin && (
                          <td className="px-5 py-4 text-right whitespace-nowrap">
                            {isSelf ? (
                              <span className="text-xs text-slate-400">Current Admin</span>
                            ) : member.blocked ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setStatusChangeTarget({ member, action: 'activate' })
                                }
                                className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                Reactivate
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setStatusChangeTarget({ member, action: 'deactivate' })
                                }
                                className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                Deactivate
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {members.map((member) => {
                const isSelf = Number(member.id) === Number(user.id);
                const isUpdatingRole = updatingRoleId === member.id;
                return (
                  <div key={member.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                          {getUserInitials(member)}
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {getUserDisplayName(member)}
                          </p>
                          <p className="text-xs text-slate-500">{member.email}</p>
                        </div>
                      </div>
                      {member.blocked ? <InactiveBadge /> : <ActiveBadge />}
                    </div>

                    <p className="text-xs text-slate-600">
                      {member.teamProfile?.designation || '—'} ·{' '}
                      {member.teamProfile?.department || '—'}
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {isAdmin ? (
                        <select
                          aria-label={`Role for ${getUserDisplayName(member)}`}
                          value={member.role?.name ?? 'Developer'}
                          disabled={isSelf || isUpdatingRole}
                          onChange={(e) =>
                            handleRoleChange(member, e.target.value as AppRoleName)
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                        >
                          {APP_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <RoleBadge role={member.role?.name} />
                      )}

                      {isAdmin && !isSelf && (
                        member.blocked ? (
                          <button
                            type="button"
                            onClick={() =>
                              setStatusChangeTarget({ member, action: 'activate' })
                            }
                            className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            Reactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setStatusChangeTarget({ member, action: 'deactivate' })
                            }
                            className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Deactivate
                          </button>
                        )
                      )}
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
              Page {pagination.page} of {pagination.pageCount} ({pagination.total} members)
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

      {/* Admin Create Member Modal */}
      {isAdmin && createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">Add Team Member</h3>
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setCreateForm(EMPTY_CREATE_FORM);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close modal"
              >
                <CloseIcon />
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="tm-display-name"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Display Name *
                </label>
                <input
                  id="tm-display-name"
                  type="text"
                  required
                  value={createForm.displayName}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, displayName: e.target.value }))
                  }
                  placeholder="Rohan Kulkarni"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="tm-email" className="mb-1 block text-xs font-semibold text-slate-700">
                  Email *
                </label>
                <input
                  id="tm-email"
                  type="email"
                  required
                  value={createForm.email}
                  onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="rohan@teampulse.local"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="tm-password"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Initial Password (min 6 chars) *
                </label>
                <input
                  id="tm-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={createForm.initialPassword}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, initialPassword: e.target.value }))
                  }
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="tm-designation"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Designation *
                  </label>
                  <input
                    id="tm-designation"
                    type="text"
                    required
                    value={createForm.designation}
                    onChange={(e) =>
                      setCreateForm((f) => ({ ...f, designation: e.target.value }))
                    }
                    placeholder="Full-Stack Developer"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="tm-department"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Department *
                  </label>
                  <input
                    id="tm-department"
                    type="text"
                    required
                    value={createForm.department}
                    onChange={(e) =>
                      setCreateForm((f) => ({ ...f, department: e.target.value }))
                    }
                    placeholder="Engineering"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="tm-role" className="mb-1 block text-xs font-semibold text-slate-700">
                  Application Role *
                </label>
                <select
                  id="tm-role"
                  value={createForm.role}
                  onChange={(e) =>
                    setCreateForm((f) => ({ ...f, role: e.target.value as AppRoleName }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  {APP_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    setCreateForm(EMPTY_CREATE_FORM);
                  }}
                  disabled={createSubmitting}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSubmitting}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-blue-400"
                >
                  {createSubmitting ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activate / Deactivate Confirmation Modal (Admin Only) */}
      {isAdmin && statusChangeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              {statusChangeTarget.action === 'activate'
                ? 'Reactivate Team Member?'
                : 'Deactivate Team Member?'}
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Are you sure you want to {statusChangeTarget.action}{' '}
              <strong className="font-semibold text-slate-900">
                {getUserDisplayName(statusChangeTarget.member)}
              </strong>{' '}
              ({statusChangeTarget.member.email})?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {statusChangeTarget.action === 'activate'
                ? 'This will restore workspace login access and make them available again in active assignment dropdowns.'
                : 'This will block future login and exclude them from new assignment dropdowns while preserving all historical tasks, updates, blockers, and knowledge articles with an Inactive indicator.'}
            </p>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusChangeTarget(null)}
                disabled={statusChangeSubmitting}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStatusChangeConfirm}
                disabled={statusChangeSubmitting}
                className={
                  statusChangeTarget.action === 'activate'
                    ? 'rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:bg-emerald-400'
                    : 'rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:bg-rose-400'
                }
              >
                {statusChangeSubmitting
                  ? statusChangeTarget.action === 'activate'
                    ? 'Reactivating...'
                    : 'Deactivating...'
                  : statusChangeTarget.action === 'activate'
                    ? 'Confirm Reactivation'
                    : 'Confirm Deactivation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
