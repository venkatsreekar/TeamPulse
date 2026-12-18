'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RoleIconBadge } from './Badges';
import type {
  CompanyInvitationSummary,
  CompanyMembershipSummary,
  DemoPaymentTransactionSummary,
  InvitableRole,
  OwnershipTransferSummary,
  SanitizedUser,
  SubscriptionSummary,
} from '@/types/teampulse';

interface CompanyHubViewProps {
  user: SanitizedUser;
}

export default function CompanyHubView({ user }: CompanyHubViewProps) {
  const router = useRouter();
  const membershipType = user.membership?.membershipType ?? 'RESOURCE';
  const isPrimaryOwner = membershipType === 'PRIMARY_OWNER';
  const isManagerOrOwner = isPrimaryOwner || membershipType === 'MANAGER';

  const [companyName, setCompanyName] = useState(user.company?.name ?? '');
  const [editingName, setEditingName] = useState(false);
  const [savingName, setSavingName] = useState(false);

  const [members, setMembers] = useState<CompanyMembershipSummary[]>([]);
  const [invitations, setInvitations] = useState<CompanyInvitationSummary[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null);
  const [transactions, setTransactions] = useState<DemoPaymentTransactionSummary[]>([]);
  const [transfers, setTransfers] = useState<OwnershipTransferSummary[]>([]);
  const [transferTargetDocId, setTransferTargetDocId] = useState('');
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [latestInviteLink, setLatestInviteLink] = useState<string | null>(null);

  // Invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<InvitableRole>('RESOURCE');
  const [inviteDisplayName, setInviteDisplayName] = useState('');
  const [inviteSubmitting, setInviteSubmitting] = useState(false);

  // Direct Manager creation form (Primary Owner only)
  const [mgrDisplayName, setMgrDisplayName] = useState('');
  const [mgrEmail, setMgrEmail] = useState('');
  const [mgrPassword, setMgrPassword] = useState('');
  const [mgrSubmitting, setMgrSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const requests: Promise<Response>[] = [
        fetch('/api/company/members?pageSize=100', { cache: 'no-store' }),
      ];
      if (isManagerOrOwner) {
        requests.push(fetch('/api/company/invitations?pageSize=100', { cache: 'no-store' }));
        requests.push(fetch('/api/company/ownership-transfers', { cache: 'no-store' }));
      } else {
        requests.push(Promise.resolve(new Response(null, { status: 204 })));
        requests.push(Promise.resolve(new Response(null, { status: 204 })));
      }
      if (isPrimaryOwner) {
        requests.push(fetch('/api/subscriptions/current', { cache: 'no-store' }));
      }

      const [membersRes, invitesRes, transfersRes, subRes] = await Promise.all(requests);
      if (
        membersRes.status === 401 ||
        invitesRes?.status === 401 ||
        transfersRes?.status === 401 ||
        subRes?.status === 401
      ) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const membersJson = await membersRes.json().catch(() => ({}));
      if (!membersRes.ok) {
        setError(membersJson.error || 'Failed to load company members');
      } else {
        setMembers(Array.isArray(membersJson.data) ? membersJson.data : []);
      }

      if (invitesRes && invitesRes.status !== 204) {
        const invitesJson = await invitesRes.json().catch(() => ({}));
        if (invitesRes.ok) {
          setInvitations(Array.isArray(invitesJson.data) ? invitesJson.data : []);
        }
      }

      if (transfersRes && transfersRes.status !== 204) {
        const transfersJson = await transfersRes.json().catch(() => ({}));
        if (transfersRes.ok) {
          setTransfers(Array.isArray(transfersJson.data) ? transfersJson.data : []);
        }
      }

      if (subRes) {
        const subJson = await subRes.json().catch(() => ({}));
        if (subRes.ok && subJson.data) {
          setSubscription(subJson.data.subscription ?? null);
          setTransactions(
            Array.isArray(subJson.data.transactions) ? subJson.data.transactions : []
          );
        }
      }
    } catch {
      setError('Unable to load company workspace');
    } finally {
      setLoading(false);
    }
  }, [isManagerOrOwner, isPrimaryOwner, router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  async function handleSaveCompanyName(e: React.FormEvent) {
    e.preventDefault();
    if (!isPrimaryOwner || savingName) return;
    setSavingName(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/company/current', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: companyName.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to update company name');
        return;
      }
      setEditingName(false);
      setFeedback('Company name updated.');
      router.refresh();
    } finally {
      setSavingName(false);
    }
  }

  async function handleSendInvite(e: React.FormEvent) {
    e.preventDefault();
    if (inviteSubmitting) return;
    setInviteSubmitting(true);
    setError(null);
    setFeedback(null);
    setLatestInviteLink(null);

    try {
      const res = await fetch('/api/company/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          invitedRole: inviteRole,
          ...(inviteDisplayName.trim() ? { displayName: inviteDisplayName.trim() } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to create invitation');
        return;
      }

      const rawToken = json.inviteToken as string | undefined;
      if (rawToken && typeof window !== 'undefined') {
        const path = inviteRole === 'MANAGER' ? '/manager/signup' : '/resource/signup';
        setLatestInviteLink(`${window.location.origin}${path}?token=${encodeURIComponent(rawToken)}`);
      }
      setInviteEmail('');
      setInviteDisplayName('');
      setFeedback(`Invitation created for ${json.data?.email ?? 'member'}.`);
      await loadData();
    } finally {
      setInviteSubmitting(false);
    }
  }

  async function handleCreateManager(e: React.FormEvent) {
    e.preventDefault();
    if (!isPrimaryOwner || mgrSubmitting) return;
    setMgrSubmitting(true);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch('/api/company/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: mgrDisplayName.trim(),
          email: mgrEmail.trim(),
          password: mgrPassword,
          membershipType: 'MANAGER',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to create manager');
        return;
      }
      setMgrDisplayName('');
      setMgrEmail('');
      setMgrPassword('');
      setFeedback('Manager account created.');
      await loadData();
    } finally {
      setMgrSubmitting(false);
    }
  }

  async function handleToggleStatus(member: CompanyMembershipSummary) {
    if (!member.documentId) return;
    const nextStatus = member.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setError(null);
    setFeedback(null);

    const res = await fetch(`/api/company/members/${encodeURIComponent(member.documentId)}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to update member status');
      return;
    }
    setFeedback(`Updated ${member.displayName} to ${nextStatus}.`);
    await loadData();
  }

  async function handleRevokeInvite(docId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/company/invitations/${encodeURIComponent(docId)}/revoke`, {
      method: 'POST',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to revoke invitation');
      return;
    }
    setFeedback('Invitation revoked.');
    await loadData();
  }

  async function handleInitiateTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!isPrimaryOwner || !transferTargetDocId || transferSubmitting) return;
    setTransferSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/company/ownership-transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toMembershipDocumentId: transferTargetDocId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to initiate ownership transfer');
        return;
      }
      setTransferTargetDocId('');
      setFeedback('Ownership transfer initiated. The selected Manager must accept it.');
      await loadData();
    } finally {
      setTransferSubmitting(false);
    }
  }

  async function handleCancelTransfer(docId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/company/ownership-transfers/${encodeURIComponent(docId)}/cancel`,
      { method: 'POST' }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to cancel transfer');
      return;
    }
    setFeedback('Ownership transfer cancelled.');
    await loadData();
  }

  async function handleAcceptTransfer(docId: string) {
    setError(null);
    setFeedback(null);
    const res = await fetch(
      `/api/company/ownership-transfers/${encodeURIComponent(docId)}/accept`,
      { method: 'POST' }
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Failed to accept ownership transfer');
      return;
    }
    setFeedback('Ownership transfer accepted! You are now the Primary Owner.');
    await loadData();
    router.refresh();
  }

  const activeManagers = members.filter(
    (m) => m.membershipType === 'MANAGER' && m.status === 'ACTIVE' && m.documentId
  );
  const pendingTransfer = transfers.find((t) => t.status === 'PENDING') ?? null;

  return (
    <div className="min-w-0 space-y-6">
      {/* Company Identity Card */}
      <section className="rounded-3xl border border-white/80 bg-white/80 p-6 shadow-sm backdrop-blur-md">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
              {membershipType.replace('_', ' ')}
            </span>
            {editingName ? (
              <form onSubmit={handleSaveCompanyName} className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  required
                  minLength={2}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900"
                />
                <button
                  type="submit"
                  disabled={savingName}
                  className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingName(false);
                    setCompanyName(user.company?.name ?? '');
                  }}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="mt-2 flex items-center gap-3">
                <h2 className="text-xl font-bold text-slate-900">{companyName || user.company?.name}</h2>
                {isPrimaryOwner && (
                  <button
                    type="button"
                    onClick={() => setEditingName(true)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Rename
                  </button>
                )}
              </div>
            )}
            <p className="mt-1 text-xs text-slate-500">
              Slug: <span className="font-mono">{user.company?.slug}</span> • Workspace Status:{' '}
              <span className="font-semibold text-emerald-700">{user.company?.status}</span>
            </p>
          </div>
        </div>
      </section>

      {/* Primary Owner Subscription & Billing Overview */}
      {isPrimaryOwner && (
        <section className="rounded-3xl border border-white/80 bg-white/80 p-6 shadow-sm backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">Subscription & Demo Billing</h3>
              <p className="mt-1 text-xs text-slate-500">
                Demo Payment — No real money will be charged. Only the Primary Owner can view or manage billing.
              </p>
            </div>
            <button
              type="button"
              onClick={() => router.push('/onboarding')}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Change / Upgrade Plan
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <div className="rounded-2xl bg-slate-50/90 p-3">
              <span className="block text-[11px] font-semibold text-slate-500">Plan</span>
              <span className="mt-1 block text-sm font-bold text-slate-900">
                {subscription?.planName ?? 'None'}
              </span>
            </div>
            <div className="rounded-2xl bg-slate-50/90 p-3">
              <span className="block text-[11px] font-semibold text-slate-500">Billing Cycle</span>
              <span className="mt-1 block text-sm font-bold text-slate-900">
                {subscription?.billingCycle ?? '—'}
              </span>
            </div>
            <div className="rounded-2xl bg-slate-50/90 p-3">
              <span className="block text-[11px] font-semibold text-slate-500">Status</span>
              <span className="mt-1 block text-sm font-bold text-emerald-700">
                {subscription?.status ?? 'PENDING'}
              </span>
            </div>
            <div className="rounded-2xl bg-slate-50/90 p-3">
              <span className="block text-[11px] font-semibold text-slate-500">Expires</span>
              <span className="mt-1 block text-xs font-semibold text-slate-800">
                {subscription?.expiryDate
                  ? new Date(subscription.expiryDate).toLocaleDateString()
                  : '—'}
              </span>
            </div>
          </div>

          {transactions.length > 0 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Transaction Ref</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Amount</th>
                    <th className="py-2">Attempted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.slice(0, 5).map((t) => (
                    <tr key={t.transactionRef}>
                      <td className="py-2 pr-3 font-mono text-slate-800">{t.transactionRef}</td>
                      <td className="py-2 pr-3 font-semibold">{t.status}</td>
                      <td className="py-2 pr-3">
                        {t.currency} {t.amount}
                      </td>
                      <td className="py-2 text-slate-500">
                        {t.attemptedAt ? new Date(t.attemptedAt).toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Ownership Transfer Panel (Primary Owner & Managers) */}
      {isManagerOrOwner && (
        <section className="rounded-3xl border border-white/80 bg-white/80 p-6 shadow-sm backdrop-blur-md">
          <h3 className="text-base font-bold text-slate-900">Primary Ownership Transfer</h3>
          {pendingTransfer ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs">
              <div>
                <p className="font-semibold text-amber-900">
                  Pending transfer from {pendingTransfer.fromMembership?.displayName} to{' '}
                  {pendingTransfer.toMembership?.displayName}
                </p>
                <p className="mt-0.5 text-amber-800">
                  Expires {new Date(pendingTransfer.expiresAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex gap-2">
                {isPrimaryOwner && (
                  <button
                    type="button"
                    onClick={() => handleCancelTransfer(pendingTransfer.documentId)}
                    className="rounded-xl border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    Cancel Transfer
                  </button>
                )}
                {!isPrimaryOwner &&
                  pendingTransfer.toMembership?.documentId === user.membership?.documentId && (
                    <button
                      type="button"
                      onClick={() => handleAcceptTransfer(pendingTransfer.documentId)}
                      className="rounded-xl bg-emerald-600 px-3.5 py-1.5 font-semibold text-white hover:bg-emerald-700"
                    >
                      Accept Ownership Transfer
                    </button>
                  )}
              </div>
            </div>
          ) : isPrimaryOwner ? (
            <form onSubmit={handleInitiateTransfer} className="mt-3 flex flex-wrap items-center gap-3">
              <select
                value={transferTargetDocId}
                onChange={(e) => setTransferTargetDocId(e.target.value)}
                required
                className="w-full max-w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm sm:w-auto"
              >
                <option value="">Select active Manager...</option>
                {activeManagers.map((m) => (
                  <option key={m.documentId!} value={m.documentId!}>
                    {m.displayName} ({m.user?.email})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={transferSubmitting || activeManagers.length === 0}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {transferSubmitting ? 'Initiating...' : 'Initiate Ownership Transfer'}
              </button>
            </form>
          ) : (
            <p className="mt-2 text-xs text-slate-500">No pending ownership transfer requests.</p>
          )}
        </section>
      )}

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
      {latestInviteLink && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900">
          <p className="font-semibold">Shareable Invitation Link (copy now — token is hashed in DB):</p>
          <p className="mt-1 break-all font-mono">{latestInviteLink}</p>
        </div>
      )}

      {/* Invite & Manager Creation Forms */}
      {isManagerOrOwner && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-3xl border border-white/80 bg-white/80 p-6 shadow-sm backdrop-blur-md">
            <h3 className="text-base font-bold text-slate-900">Invite Team Member</h3>
            <p className="mt-1 text-xs text-slate-500">
              {isPrimaryOwner
                ? 'Primary Owners can invite both Managers and Resources.'
                : 'Managers can invite Resources.'}
            </p>
            <form onSubmit={handleSendInvite} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Enter member email"
                  required
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as InvitableRole)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="RESOURCE">Resource</option>
                  {isPrimaryOwner && <option value="MANAGER">Manager</option>}
                </select>
              </div>
              <input
                type="text"
                value={inviteDisplayName}
                onChange={(e) => setInviteDisplayName(e.target.value)}
                placeholder="Enter display name (optional)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={inviteSubmitting}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {inviteSubmitting ? 'Creating...' : 'Create Invitation'}
              </button>
            </form>
          </section>

          {isPrimaryOwner && (
            <section className="rounded-3xl border border-white/80 bg-white/80 p-6 shadow-sm backdrop-blur-md">
              <h3 className="text-base font-bold text-slate-900">Create Manager Directly</h3>
              <p className="mt-1 text-xs text-slate-500">
                Primary Owner privilege: provision a Manager account immediately.
              </p>
              <form onSubmit={handleCreateManager} className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={mgrDisplayName}
                    onChange={(e) => setMgrDisplayName(e.target.value)}
                    placeholder="Enter manager name"
                    required
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="email"
                    value={mgrEmail}
                    onChange={(e) => setMgrEmail(e.target.value)}
                    placeholder="Enter manager email"
                    required
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <input
                  type="password"
                  value={mgrPassword}
                  onChange={(e) => setMgrPassword(e.target.value)}
                  placeholder="Enter initial password (min 6 chars)"
                  required
                  minLength={6}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={mgrSubmitting}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {mgrSubmitting ? 'Provisioning...' : 'Create Manager'}
                </button>
              </form>
            </section>
          )}
        </div>
      )}

      {/* Company Members List */}
      <section className="min-w-0 overflow-hidden rounded-3xl border border-white/80 bg-white/80 p-6 shadow-sm backdrop-blur-md">
        <h3 className="text-base font-bold text-slate-900">Company Members ({members.length})</h3>
        {loading ? (
          <p className="mt-3 text-sm text-slate-500">Loading members...</p>
        ) : (
          <div className="mt-4 w-full overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 pr-4">Status</th>
                  {isManagerOrOwner && <th className="py-2 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => {
                  const canToggle =
                    m.membershipType !== 'PRIMARY_OWNER' &&
                    m.documentId !== user.membership?.documentId &&
                    (isPrimaryOwner || m.membershipType === 'RESOURCE');

                  return (
                    <tr
                      key={m.documentId ?? m.user?.email}
                      className="transition-colors hover:bg-slate-50/90"
                    >
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        <span className="inline-flex items-center gap-2">
                          <RoleIconBadge membershipType={m.membershipType} size="sm" />
                          <span>{m.displayName}</span>
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{m.user?.email}</td>
                      <td className="py-3 pr-4">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {m.membershipType}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            m.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      {isManagerOrOwner && (
                        <td className="py-3 text-right">
                          {canToggle ? (
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(m)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              {m.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Invitations List */}
      {isManagerOrOwner && (
        <section className="rounded-3xl border border-white/80 bg-white/80 p-6 shadow-sm backdrop-blur-md">
          <h3 className="text-base font-bold text-slate-900">
            Company Invitations ({invitations.length})
          </h3>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invitations.map((inv) => {
                  const canRevoke =
                    inv.status === 'PENDING' &&
                    (isPrimaryOwner || inv.invitedRole === 'RESOURCE');
                  return (
                    <tr key={inv.documentId}>
                      <td className="py-3 pr-4 text-slate-800">{inv.email}</td>
                      <td className="py-3 pr-4 text-xs font-semibold text-slate-700">
                        {inv.invitedRole}
                      </td>
                      <td className="py-3 pr-4 text-xs font-semibold text-slate-600">
                        {inv.status}
                      </td>
                      <td className="py-3 text-right">
                        {canRevoke ? (
                          <button
                            type="button"
                            onClick={() => handleRevokeInvite(inv.documentId)}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                          >
                            Revoke
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
