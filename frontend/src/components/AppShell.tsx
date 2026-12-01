'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { getUserDisplayName, getUserInitials } from '@/lib/format';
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

const ACTIVE_NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { href: '/tasks', label: 'Tasks', icon: TasksIcon },
];

const UPCOMING_DAY3_ITEMS = [
  { label: 'Daily Updates', icon: UpdatesIcon },
  { label: 'Blockers', icon: BlockersIcon },
  { label: 'Knowledge Library', icon: KnowledgeIcon },
  { label: 'Team', icon: TeamIcon },
];

export default function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName = getUserDisplayName(user);
  const initials = getUserInitials(user);
  const roleName = user.role?.name ?? 'Developer';
  const subtitle =
    roleName === 'Developer'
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
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5">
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
          {ACTIVE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={isActive ? 'h-5 w-5 text-blue-600' : 'h-5 w-5 text-slate-400'} />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {UPCOMING_DAY3_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                aria-disabled="true"
                title="Scheduled for Day 3 implementation"
                className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400 cursor-not-allowed select-none"
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-5 w-5 text-slate-300" />
                  <span>{item.label}</span>
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                  Day 3
                </span>
              </div>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-100 pt-4">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Account
        </p>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60"
        >
          <LogoutIcon className="h-5 w-5 text-slate-400" />
          <span>{loggingOut ? 'Signing out...' : 'Logout'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F8FC] text-slate-900 lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64 lg:border-r lg:border-slate-200/80 lg:bg-white">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-slate-200 bg-white shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/95 px-4 py-3.5 backdrop-blur-sm sm:px-6 lg:px-8">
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
              <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3 py-1.5">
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
