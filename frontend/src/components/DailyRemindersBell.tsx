'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { DailyReminderSummary } from '@/types/teampulse';

function BellIcon() {
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
      />
    </svg>
  );
}

export default function DailyRemindersBell() {
  const [open, setOpen] = useState(false);
  const [reminders, setReminders] = useState<DailyReminderSummary[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [dismissingId, setDismissingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const loadReminders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v2/daily-plans/reminders', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json();
      setReminders(Array.isArray(json.reminders) ? json.reminders : []);
      setActiveCount(typeof json.activeCount === 'number' ? json.activeCount : 0);
    } catch {
      // Ignore transient polling failures
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) void loadReminders();
    });
    const interval = setInterval(() => {
      void loadReminders();
    }, 60_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [loadReminders]);

  useEffect(() => {
    if (!open) return;
    function handleOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  async function handleDismiss(documentId: string) {
    setDismissingId(documentId);
    try {
      const res = await fetch(
        `/api/v2/daily-plans/reminders/${encodeURIComponent(documentId)}/dismiss`,
        { method: 'POST' }
      );
      if (res.ok) {
        setReminders((prev) => prev.filter((item) => item.documentId !== documentId));
        setActiveCount((prev) => Math.max(0, prev - 1));
      }
    } finally {
      setDismissingId(null);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          if (!open) void loadReminders();
        }}
        aria-label="Daily work reminders"
        aria-expanded={open}
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-white/85 bg-white/75 text-slate-600 shadow-xs backdrop-blur-sm transition hover:border-blue-200/80 hover:bg-white hover:text-blue-700"
      >
        <BellIcon />
        {activeCount > 0 && (
          <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white shadow-xs">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200/90 bg-white p-3 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Daily Work Reminders
              </h3>
              <p className="text-[11px] text-slate-500">
                {activeCount === 0
                  ? 'You are all caught up today'
                  : `${activeCount} pending reminder${activeCount === 1 ? '' : 's'}`}
              </p>
            </div>
            <Link
              href="/resource/daily-updates"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Open Updates
            </Link>
          </div>

          <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">
            {loading && reminders.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">Checking reminders...</p>
            ) : reminders.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">
                No pending Work Plan or EOD Report reminders.
              </p>
            ) : (
              reminders.map((reminder) => (
                <div
                  key={reminder.documentId}
                  className="rounded-xl border border-amber-200/70 bg-amber-50/70 p-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-amber-900">
                      {reminder.reminderType === 'MORNING_PLAN'
                        ? 'Work Plan Pending'
                        : 'End-of-Day Report Pending'}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-amber-700">
                      {reminder.workingDate}
                    </span>
                  </div>
                  <p className="mt-1 text-amber-800">{reminder.message}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <Link
                      href="/resource/daily-updates"
                      onClick={() => setOpen(false)}
                      className="font-semibold text-indigo-700 hover:underline"
                    >
                      Submit now →
                    </Link>
                    <button
                      type="button"
                      disabled={dismissingId === reminder.documentId}
                      onClick={() => handleDismiss(reminder.documentId)}
                      className="rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                    >
                      {dismissingId === reminder.documentId ? 'Dismissing...' : 'Dismiss'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
