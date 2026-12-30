'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { formatCalendarDate, formatTimestamp } from '@/lib/format';
import type { DailyLogSummary } from '@/types/teampulse';

interface DailyUpdateDetailModalProps {
  update: DailyLogSummary | null;
  portal: 'manager' | 'resource';
  onClose: () => void;
  onSubmitDraft?: (documentId: string) => Promise<void> | void;
  submittingId?: string | null;
}

export default function DailyUpdateDetailModal({
  update,
  portal,
  onClose,
  onSubmitDraft,
  submittingId,
}: DailyUpdateDetailModalProps) {
  useEffect(() => {
    if (!update) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [update, onClose]);

  if (!update) return null;

  const resourceName =
    update.resourceMembership?.displayName ||
    update.resourceMembership?.user?.email ||
    'Resource';

  const projectLabel = update.project
    ? `${update.project.projectKey} — ${update.project.name}`
    : 'General / Company-wide';

  const detailHref =
    portal === 'manager'
      ? `/manager/daily-updates/${update.documentId}`
      : `/resource/daily-updates/${update.documentId}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Daily Update Details"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">Daily Update Details</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  update.status === 'SUBMITTED'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                }`}
              >
                {update.status}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {resourceName} • {formatCalendarDate(update.updateDate)} • {projectLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:grid-cols-3">
            <div>
              <span className="font-semibold text-slate-500">Update Date</span>
              <p className="mt-0.5 font-medium text-slate-900">
                {formatCalendarDate(update.updateDate)}
              </p>
            </div>
            <div>
              <span className="font-semibold text-slate-500">Project / Scope</span>
              <p className="mt-0.5 font-medium text-slate-900">{projectLabel}</p>
            </div>
            <div>
              <span className="font-semibold text-slate-500">Submitted At</span>
              <p className="mt-0.5 font-medium text-slate-900">
                {update.submittedAt ? formatTimestamp(update.submittedAt) : 'Draft (not submitted)'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Work Completed
              </h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                {update.completedWork}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Planned Work
              </h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                {update.plannedWork}
              </p>
            </div>
          </div>

          {update.issuesOrAssistanceNeeded && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rose-700">
                Issues / Assistance Needed
              </h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-rose-900">
                {update.issuesOrAssistanceNeeded}
              </p>
            </div>
          )}

          {update.additionalNotes && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Additional Notes
              </h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
                {update.additionalNotes}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <Link
            href={detailHref}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            {portal === 'resource' && update.status === 'DRAFT'
              ? 'Open Full Page to Edit →'
              : 'Open Full Detail Page →'}
          </Link>
          <div className="flex items-center gap-2">
            {portal === 'resource' && update.status === 'DRAFT' && onSubmitDraft && (
              <button
                type="button"
                disabled={submittingId === update.documentId}
                onClick={() => onSubmitDraft(update.documentId)}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {submittingId === update.documentId ? 'Submitting...' : 'Submit Update'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
