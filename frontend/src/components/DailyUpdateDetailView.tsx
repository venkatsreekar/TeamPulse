'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { DailyLogSummary } from '@/types/teampulse';

function getErrorMessage(json: unknown, fallback: string): string {
  const data = json as { error?: string | { message?: string } } | null;
  if (typeof data?.error === 'string' && data.error) return data.error;
  if (data?.error && typeof data.error === 'object' && typeof data.error.message === 'string' && data.error.message) {
    return data.error.message;
  }
  return fallback;
}

export default function DailyUpdateDetailView({
  documentId,
  portal,
}: {
  documentId: string;
  portal: 'manager' | 'resource';
}) {
  const [entry, setEntry] = useState<DailyLogSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [completedWork, setCompletedWork] = useState('');
  const [plannedWork, setPlannedWork] = useState('');
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [issuesOrAssistanceNeeded, setIssuesOrAssistanceNeeded] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`/api/v2/daily-updates/${encodeURIComponent(documentId)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(getErrorMessage(json, 'Failed to load daily update'));
        }
        return json.data as DailyLogSummary;
      })
      .then((data) => {
        if (!active) return;
        setEntry(data);
        setCompletedWork(data.completedWork || '');
        setPlannedWork(data.plannedWork || '');
        setAdditionalNotes(data.additionalNotes || '');
        setIssuesOrAssistanceNeeded(data.issuesOrAssistanceNeeded || '');
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load daily update');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [documentId]);

  const handleSave = async (submitNow = false) => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/v2/daily-updates/${encodeURIComponent(documentId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          completedWork,
          plannedWork,
          additionalNotes: additionalNotes.trim() || null,
          issuesOrAssistanceNeeded: issuesOrAssistanceNeeded.trim() || null,
          ...(submitNow ? { status: 'SUBMITTED' } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(getErrorMessage(json, 'Failed to update daily update'));
      }
      setEntry(json.data);
      setSuccessMsg(submitNow ? 'Daily update submitted.' : 'Daily update saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update daily update');
    } finally {
      setSaving(false);
    }
  };

  const backHref = portal === 'manager' ? '/manager/daily-updates' : '/resource/daily-updates';

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading daily update...
      </div>
    );
  }

  if (error && !entry) {
    return (
      <div className="space-y-4">
        <Link href={backHref} className="text-sm font-medium text-indigo-600 hover:underline">
          &larr; Back to Daily Updates
        </Link>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      </div>
    );
  }

  if (!entry) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Link href={backHref} className="text-sm font-medium text-indigo-600 hover:underline">
          &larr; Back to Daily Updates
        </Link>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${
            entry.status === 'SUBMITTED'
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
              : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
          }`}
        >
          {entry.status}
        </span>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">
          Daily Update — {entry.updateDate}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Author:{' '}
          {entry.resourceMembership?.displayName ||
            entry.resourceMembership?.user?.email ||
            'Resource'}{' '}
          • Scope:{' '}
          {entry.project
            ? `${entry.project.projectKey} — ${entry.project.name}`
            : 'General / Company-wide'}
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
            {successMsg}
          </div>
        )}

        {portal === 'resource' ? (
          <div className="mt-5 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Completed Work</label>
              <textarea
                rows={4}
                value={completedWork}
                onChange={(e) => setCompletedWork(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Planned Work</label>
              <textarea
                rows={4}
                value={plannedWork}
                onChange={(e) => setPlannedWork(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Additional Notes
              </label>
              <textarea
                rows={3}
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Issues or Assistance Needed
              </label>
              <textarea
                rows={2}
                value={issuesOrAssistanceNeeded}
                onChange={(e) => setIssuesOrAssistanceNeeded(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Save Changes
              </button>
              {entry.status === 'DRAFT' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(true)}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Save &amp; Submit
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="rounded-lg bg-slate-50 p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Completed Work
              </h2>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{entry.completedWork}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Planned Work
              </h2>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{entry.plannedWork}</p>
            </div>
            {entry.additionalNotes && (
              <div className="rounded-lg bg-slate-50 p-4">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Additional Notes
                </h2>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">
                  {entry.additionalNotes}
                </p>
              </div>
            )}
            {entry.issuesOrAssistanceNeeded && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                  Issues or Assistance Needed
                </h2>
                <p className="mt-1 whitespace-pre-wrap text-sm text-amber-900">
                  {entry.issuesOrAssistanceNeeded}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
