'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { getUserDisplayName, getUserInitials, isContributorRole } from '@/lib/format';
import type { SanitizedUser } from '@/types/teampulse';
import { ActiveBadge, InactiveBadge, RoleBadge } from './Badges';
import IssueNotificationsBell from './IssueNotificationsBell';
import {
  BlockersIcon,
  ChevronDownIcon,
  CloseIcon,
  DashboardIcon,
  KnowledgeIcon,
  LogoutIcon,
  MenuIcon,
  TasksIcon,
  TeamIcon,
  TeamPulseLogo,
  UpdatesIcon,
  UserIcon,
} from './Icons';

interface AppShellProps {
  user: SanitizedUser;
  children: React.ReactNode;
}

const LEGACY_NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { href: '/tasks', label: 'Tasks', icon: TasksIcon },
  { href: '/daily-updates', label: 'Daily Updates', icon: UpdatesIcon },
  { href: '/blockers', label: 'Blockers', icon: BlockersIcon },
  { href: '/knowledge', label: 'Knowledge Library', icon: KnowledgeIcon },
  { href: '/team', label: 'Team', icon: TeamIcon },
];

const V2_MANAGER_NAV_ITEMS = [
  { href: '/manager/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { href: '/company', label: 'Company & Access', icon: TeamIcon },
  { href: '/manager/teams', label: 'Teams', icon: TeamIcon },
  { href: '/manager/projects', label: 'Projects', icon: TasksIcon },
  { href: '/manager/resources', label: 'Resources', icon: UserIcon },
  { href: '/manager/allocations', label: 'Allocations', icon: DashboardIcon },
  { href: '/manager/tasks', label: 'Tasks & Dependencies', icon: TasksIcon },
  { href: '/manager/daily-updates', label: 'Daily Updates', icon: UpdatesIcon },
];

const V2_RESOURCE_NAV_ITEMS = [
  { href: '/resource/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { href: '/company', label: 'Company & Access', icon: TeamIcon },
  { href: '/resource/teams', label: 'My Teams', icon: TeamIcon },
  { href: '/resource/my-work', label: 'My Work', icon: DashboardIcon },
  { href: '/resource/my-work/allocations', label: 'My Allocations', icon: TasksIcon },
  { href: '/resource/my-work/tasks', label: 'My Tasks', icon: TasksIcon },
  { href: '/resource/daily-updates', label: 'Daily Updates', icon: UpdatesIcon },
];

const V2_PENDING_OWNER_NAV_ITEMS = [
  { href: '/onboarding', label: 'Workspace Onboarding', icon: DashboardIcon },
];

export default function AppShell({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);

  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setProfileMenuOpen(false);
    setProfileModalOpen(false);
    setMobileMenuOpen(false);
  }

  const profileContainerRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const menuItemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const isV2User = Boolean(user.membership);
  const isPendingCompany = user.company?.status === 'PENDING_ACTIVATION';
  const isV2Manager =
    user.membership?.membershipType === 'PRIMARY_OWNER' ||
    user.membership?.membershipType === 'MANAGER';
  const NAV_ITEMS = isV2User
    ? isPendingCompany
      ? V2_PENDING_OWNER_NAV_ITEMS
      : isV2Manager
        ? V2_MANAGER_NAV_ITEMS
        : V2_RESOURCE_NAV_ITEMS
    : LEGACY_NAV_ITEMS;

  const displayName = getUserDisplayName(user);
  const initials = getUserInitials(user);
  const roleName =
    user.membership?.membershipType === 'PRIMARY_OWNER'
      ? 'Primary Owner'
      : user.membership?.membershipType === 'MANAGER'
        ? 'Manager'
        : user.membership?.membershipType === 'RESOURCE'
          ? 'Resource'
          : user.role?.name ?? 'Developer';
  const subtitle = user.company?.name
    ? `${user.company.name} • ${roleName}`
    : isContributorRole(roleName)
      ? "Here's a summary of your assigned work today"
      : "Here's what's happening with your team today";

  // Outside click and Escape handling for profile dropdown and profile modal
  useEffect(() => {
    if (!profileMenuOpen && !profileModalOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        profileMenuOpen &&
        profileContainerRef.current &&
        !profileContainerRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (profileMenuOpen) {
        event.preventDefault();
        setProfileMenuOpen(false);
        profileTriggerRef.current?.focus();
      } else if (profileModalOpen) {
        event.preventDefault();
        setProfileModalOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen, profileModalOpen]);

  async function handleLogout() {
    if (loggingOut) return;
    setProfileMenuOpen(false);
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  function handleOpenProfileModal() {
    setProfileMenuOpen(false);
    setProfileModalOpen(true);
  }

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      if (!profileMenuOpen) {
        event.preventDefault();
        setProfileMenuOpen(true);
        requestAnimationFrame(() => {
          menuItemRefs.current[0]?.focus();
        });
      }
    }
  }

  function handleMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const items = menuItemRefs.current.filter(
      (item): item is HTMLButtonElement => Boolean(item && !item.disabled),
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(currentIndex + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  const sidebarContent = (
    <div className="tp-glass-sidebar flex h-full flex-col overflow-y-auto px-4 py-5">
      <div>
        <div className="flex items-center justify-between px-2 pb-6">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <TeamPulseLogo className="h-9 w-9" />
            <div>
              <span className="block text-base font-semibold tracking-tight text-slate-900">
                Team Pulse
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
          {(() => {
            const activeHref =
              NAV_ITEMS.filter(
                (nav) => pathname === nav.href || pathname.startsWith(`${nav.href}/`)
              ).sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
            return NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = item.href === activeHref;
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
            });
          })()}
        </nav>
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
        <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white px-4 py-3.5 shadow-[0_4px_20px_-12px_rgba(15,23,42,0.08)] sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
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

            {/* Top-Right Notifications + Profile Trigger + Dropdown */}
            <div className="flex shrink-0 items-center gap-2.5">
              {(user.membership?.membershipType === 'PRIMARY_OWNER' ||
                user.membership?.membershipType === 'MANAGER') && <IssueNotificationsBell />}
              <div ref={profileContainerRef} className="relative shrink-0">
              <button
                ref={profileTriggerRef}
                type="button"
                onClick={() => setProfileMenuOpen((open) => !open)}
                onKeyDown={handleTriggerKeyDown}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-controls="tp-profile-dropdown"
                aria-label={`Account menu for ${displayName}`}
                className={`group flex items-center gap-2 rounded-2xl border px-2.5 py-1.5 text-left transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                  profileMenuOpen
                    ? 'border-blue-200/90 bg-white/95 shadow-[0_6px_18px_-8px_rgba(37,99,235,0.22)]'
                    : 'border-white/85 bg-white/75 shadow-xs backdrop-blur-sm hover:border-blue-200/75 hover:bg-white/95 hover:shadow-sm'
                }`}
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200/75 bg-blue-100/90 text-xs font-semibold text-blue-700">
                  {initials}
                </div>
                <div className="hidden items-center gap-2 sm:flex">
                  <span className="max-w-[140px] truncate text-sm font-semibold text-slate-900 md:max-w-[180px]">
                    {displayName}
                  </span>
                  <RoleBadge role={user.role?.name} />
                </div>
                <ChevronDownIcon
                  className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 group-hover:text-slate-600 motion-reduce:transition-none ${
                    profileMenuOpen ? 'rotate-180 text-blue-600' : ''
                  }`}
                />
              </button>

              {/* Profile Dropdown Menu */}
              <div
                id="tp-profile-dropdown"
                role="menu"
                aria-label="Account options"
                aria-hidden={!profileMenuOpen}
                onKeyDown={handleMenuKeyDown}
                className={`absolute right-0 top-full z-30 mt-2 w-52 max-w-[calc(100vw-2rem)] origin-top-right rounded-2xl border border-white/95 bg-white/95 shadow-[0_18px_40px_-14px_rgba(15,23,42,0.16),0_4px_14px_-4px_rgba(37,99,235,0.1)] backdrop-blur-xl transition-all duration-150 ease-out motion-reduce:transition-none motion-reduce:transform-none ${
                  profileMenuOpen
                    ? 'visible translate-y-0 scale-100 opacity-100'
                    : 'pointer-events-none invisible -translate-y-1.5 scale-[0.98] opacity-0'
                }`}
              >
                {/* Menu Actions */}
                <div className="p-1.5">
                  <button
                    ref={(el) => {
                      menuItemRefs.current[0] = el;
                    }}
                    type="button"
                    role="menuitem"
                    onClick={handleOpenProfileModal}
                    className="group flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors duration-150 hover:bg-blue-50/75 hover:text-blue-700 focus:bg-blue-50/75 focus:text-blue-700 focus:outline-none"
                  >
                    <UserIcon className="h-4 w-4 text-slate-400 transition-colors group-hover:text-blue-600 group-focus:text-blue-600" />
                    <span>My Profile</span>
                  </button>

                  <div className="my-1.5 border-t border-slate-200/65" role="separator" />

                  <button
                    ref={(el) => {
                      menuItemRefs.current[1] = el;
                    }}
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    disabled={loggingOut}
                    className="group flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-rose-600 transition-colors duration-150 hover:bg-rose-50/85 hover:text-rose-700 focus:bg-rose-50/85 focus:text-rose-700 focus:outline-none disabled:opacity-60"
                  >
                    <LogoutIcon className="h-4 w-4 text-rose-500 transition-colors group-hover:text-rose-600" />
                    <span>{loggingOut ? 'Signing out...' : 'Logout'}</span>
                  </button>
                </div>
              </div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>

      {/* My Profile Modal */}
      {profileModalOpen && (
        <div
          className="tp-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
          onClick={() => setProfileModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tp-my-profile-title"
            className="tp-glass-modal w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200/70 px-6 py-4">
              <h2 id="tp-my-profile-title" className="text-base font-semibold text-slate-900">
                My Profile
              </h2>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100/80 hover:text-slate-600"
                aria-label="Close profile dialog"
              >
                <CloseIcon className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5 px-6 py-5">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-blue-200/80 bg-blue-50 text-sm font-semibold text-blue-700">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold text-slate-900">{displayName}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <RoleBadge role={user.role?.name} />
                    {user.blocked ? <InactiveBadge /> : <ActiveBadge />}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/70 bg-white/70 p-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Email Address
                  </p>
                  <p className="mt-0.5 break-all text-sm font-medium text-slate-800">{user.email}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Designation
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-slate-800">
                    {user.teamProfile?.designation?.trim() || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Department
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-slate-800">
                    {user.teamProfile?.department?.trim() || '—'}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200/70 px-6 py-3.5">
              <Link
                href="/team"
                onClick={() => setProfileModalOpen(false)}
                className="text-xs font-semibold text-blue-600 transition-colors hover:text-blue-700"
              >
                Open Team Directory
              </Link>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="tp-btn-secondary px-4 py-1.5 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
