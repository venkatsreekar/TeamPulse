'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { SanitizedUser } from '@/types/teampulse';

export default function ManagerSettingsView({ user }: { user: SanitizedUser }) {
  const [companyName, setCompanyName] = useState(user.company?.name || '');
  const [timezone, setTimezone] = useState(user.company?.timezone || 'Asia/Kolkata');
  const [morningPlanDeadline, setMorningPlanDeadline] = useState(
    user.company?.morningPlanDeadline || '10:30'
  );
  const [eodReportDeadline, setEodReportDeadline] = useState(
    user.company?.eodReportDeadline || '18:30'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/company/current', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: companyName.trim(),
          timezone: timezone.trim(),
          morningPlanDeadline: morningPlanDeadline.trim(),
          eodReportDeadline: eodReportDeadline.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error?.message || json.error || 'Failed to update workspace settings');
        return;
      }
      setFeedback('Workspace settings and daily submission deadlines updated.');
    } catch {
      setError('Failed to update workspace settings');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Workspace Settings</h1>
        <p className="text-sm text-slate-600">
          Manage your workspace information, profile details, and Resource invitations.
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

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Workspace Details</h2>
        <form onSubmit={handleSaveCompany} className="mt-4 max-w-md space-y-3">
          <div>
            <label
              htmlFor="workspace-name"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Workspace Name
            </label>
            <input
              id="workspace-name"
              name="workspaceName"
              type="text"
              required
              minLength={2}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-600">Workspace Slug</p>
            <p className="mt-0.5 font-mono text-xs text-slate-500">
              {user.company?.slug || '—'}
            </p>
          </div>
          <div className="border-t border-slate-100 pt-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Daily Submission Deadlines
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Resources receive automatic reminders after these deadlines if their Work Plan or EOD Report is not submitted.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="workspace-timezone"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  Timezone
                </label>
                <select
                  id="workspace-timezone"
                  name="timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America/New_York</option>
                  <option value="America/Los_Angeles">America/Los_Angeles</option>
                  <option value="Europe/London">Europe/London</option>
                  <option value="Asia/Singapore">Asia/Singapore</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="morning-plan-deadline"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  Work Plan Deadline
                </label>
                <input
                  id="morning-plan-deadline"
                  name="morningPlanDeadline"
                  type="time"
                  required
                  value={morningPlanDeadline}
                  onChange={(e) => setMorningPlanDeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="eod-report-deadline"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  EOD Report Deadline
                </label>
                <input
                  id="eod-report-deadline"
                  name="eodReportDeadline"
                  type="time"
                  required
                  value={eodReportDeadline}
                  onChange={(e) => setEodReportDeadline(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
                />
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Workspace Settings'}
          </button>
        </form>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">My Manager Profile</h2>
        <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-slate-500">Display Name</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {user.membership?.displayName || user.email}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-slate-500">Email</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">{user.email}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-slate-500">Role</dt>
            <dd className="mt-0.5 font-semibold text-indigo-700">Manager</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">Resource Invitations</h2>
        <p className="mt-1 text-xs text-slate-600">
          This workspace uses a single Manager and invites Resources directly from the Resource Directory.
        </p>
        <div className="mt-4">
          <Link
            href="/manager/resources"
            className="inline-flex rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Open Resource Directory &amp; Invite →
          </Link>
        </div>
      </section>
    </div>
  );
}
