'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { formatTimestamp } from '@/lib/format';
import type { IssueNotificationSummary } from '@/types/teampulse';

export default function IssueNotificationsBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<IssueNotificationSummary[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/issue-notifications', { cache: 'no-store' });
      if (!res.ok) return;
      const json = await res.json().catch(() => ({}));
      setItems(Array.isArray(json.data) ? json.data : []);
      setUnreadCount(Number(json.meta?.unreadCount ?? 0));
    } catch {
      // Ignore silent polling errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadNotifications());
    const onFocus = () => void loadNotifications();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadNotifications]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  async function markRead(documentId: string) {
    try {
      const res = await fetch(`/api/issue-notifications/${encodeURIComponent(documentId)}/read`, {
        method: 'POST',
      });
      if (!res.ok) return;
      setItems((prev) =>
        prev.map((n) => (n.documentId === documentId ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // noop
    }
  }

  async function markAllRead() {
    try {
      const res = await fetch('/api/issue-notifications/read-all', { method: 'POST' });
      if (!res.ok) return;
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // noop
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) void loadNotifications();
        }}
        aria-label={`Issue notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:border-indigo-300 hover:text-indigo-600"
      >
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.7} className="h-4 w-4">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M10 3a4.5 4.5 0 0 0-4.5 4.5v2.382c0 .446-.148.88-.42 1.233L3.75 12.838a.75.75 0 0 0 .59 1.212h11.32a.75.75 0 0 0 .59-1.212l-1.33-1.723a2 2 0 0 1-.42-1.233V7.5A4.5 4.5 0 0 0 10 3Z"
          />
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 14.25a1.75 1.75 0 0 0 3.5 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-4 text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <span className="text-xs font-bold text-slate-900">
              Issue Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="text-[11px] font-semibold text-indigo-600 hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {loading && items.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">Loading...</p>
            ) : items.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">No issue notifications yet.</p>
            ) : (
              items.map((n) => {
                const href = n.projectIssue?.documentId
                  ? `/manager/issues/${n.projectIssue.documentId}`
                  : n.issue?.projectDocumentId
                    ? `/manager/projects/${n.issue.projectDocumentId}`
                    : '/manager/issues';
                return (
                  <Link
                    key={n.documentId}
                    href={href}
                    onClick={() => {
                      if (!n.isRead) void markRead(n.documentId);
                      setOpen(false);
                    }}
                    className={`block px-4 py-3 text-xs transition hover:bg-slate-50 ${
                      n.isRead ? 'bg-white text-slate-600' : 'bg-indigo-50/40 text-slate-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className={n.isRead ? 'font-normal' : 'font-semibold'}>{n.message}</p>
                      {!n.isRead && (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-rose-500" />
                      )}
                    </div>
                    <p className="mt-1 text-[10px] text-slate-400">
                      {formatTimestamp(n.createdAt)}
                    </p>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
