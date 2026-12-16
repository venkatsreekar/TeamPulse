'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { getUserDisplayName, getUserInitials, isContributorRole } from '@/lib/format';
import type { SanitizedUser } from '@/types/teampulse';
import { RoleBadge } from './Badges';
import {
  BlockersIcon,
  CloseIcon,
  DashboardIcon,
  KnowledgeIcon,
  LogoutIcon,
  MenuIcon,
  TasksIcon,
  TeamIcon,
  TeamPulseLogo,
  UpdatesIcon,
} from './Icons';

interface AppShellProps {
  user: SanitizedUser;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { href: '/tasks', label: 'Tasks', icon: TasksIcon },
  { href: '/daily-updates', label: 'Daily Updates', icon: UpdatesIcon },
  { href: '/blockers', label: 'Blockers', icon: BlockersIcon },
  { href: '/knowledge', label: 'Knowledge Library', icon: KnowledgeIcon },
  { href: '/team', label: 'Team', icon: TeamIcon },
];

export default function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName = getUserDisplayName(user);
  const initials = getUserInitials(user);
  const roleName = user.role?.name ?? 'Developer';
  const subtitle = isContributorRole(roleName)
    ? "Here's a summary of your assigned work today"
    : "Here's what's happening with your team today";

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  const sidebarContent = (
    <div className="tp-glass-sidebar flex h-full flex-col justify-between px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <TeamPulseLogo className="h-9 w-9" />
            <div>
              <span className="block text-base font-semibold tracking-tight text-slate-900">
                TeamPulse
              </span>
              <span className="block text-[11px] font-medium text-slate-400">
                Internal Workspace
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 lg:hidden"
            aria-label="Close navigation"
          >
            <CloseIcon />
          </button>
        </div>

        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Menu
        </p>
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`group flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'border-blue-200/80 bg-blue-50/85 text-blue-700 shadow-[0_4px_14px_-6px_rgba(37,99,235,0.28)]'
                    : 'border-transparent text-slate-600 hover:border-white/75 hover:bg-white/70 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={
                    isActive
                      ? 'h-5 w-5 text-blue-600 transition-colors'
                      : 'h-5 w-5 text-slate-400 transition-colors group-hover:text-slate-600'
                  }
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200/60 pt-4">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Account
        </p>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="group flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-sm font-medium text-slate-600 transition-all duration-150 hover:border-rose-200/70 hover:bg-rose-50/80 hover:text-rose-700 disabled:opacity-60"
        >
          <LogoutIcon className="h-5 w-5 text-slate-400 transition-colors group-hover:text-rose-600" />
          <span>{loggingOut ? 'Signing out...' : 'Logout'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="tp-app-canvas min-h-screen text-slate-900 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 lg:border-r lg:border-white/75 lg:shadow-[4px_0_24px_-12px_rgba(15,23,42,0.08)]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 tp-modal-backdrop"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-white/80 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:pl-64">
        <header className="tp-glass-header sticky top-0 z-20 border-b border-white/75 px-4 py-3.5 shadow-[0_4px_20px_-12px_rgba(15,23,42,0.08)] sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
                aria-label="Open navigation"
              >
                <MenuIcon />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold text-slate-900 sm:text-xl">
                  Welcome back, {displayName}!
                </h1>
                <p className="truncate text-xs text-slate-500 sm:text-sm">{subtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-2.5 rounded-2xl border border-white/85 bg-white/70 px-3 py-1.5 shadow-xs backdrop-blur-sm">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">
                  {initials}
                </div>
                <div className="hidden sm:block text-left">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{displayName}</span>
                    <RoleBadge role={user.role?.name} />
                  </div>
                  <p className="text-xs text-slate-500">{user.email}</p>
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
