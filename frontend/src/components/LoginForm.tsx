'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { PublicDemoProfile } from '@/lib/demo-profiles';
import type { AppRoleName } from '@/types/teampulse';
import { RoleBadge } from './Badges';
import { TeamPulseLogo } from './Icons';

interface LoginFormProps {
  quickProfiles?: PublicDemoProfile[];
}

type AuthTab = 'signin' | 'signup';
type SignupRole = 'Developer' | 'Tester';

interface RoleShowcaseItem {
  role: AppRoleName;
  tagline: string;
  highlights: string[];
  accent: string;
  badgeClass: string;
}

const ROLE_SHOWCASE: readonly RoleShowcaseItem[] = [
  {
    role: 'Team Lead',
    tagline: 'Coordinate sprint execution & team rhythm',
    highlights: [
      'Assign & time-box tasks for Developers and Testers',
      'Track daily standup compliance across the team',
      'Read assignee progress notes & triage blockers',
    ],
    accent: 'from-sky-400/20 to-blue-500/20 border-sky-400/40',
    badgeClass: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
  },
  {
    role: 'Developer',
    tagline: 'Ship tasks, flag blockers & share context',
    highlights: [
      'Update task completion status & send time/help notes',
      'Post daily standups with persistent blocker links',
      'Convert resolved blockers into Knowledge articles',
    ],
    accent: 'from-emerald-400/20 to-teal-500/20 border-emerald-400/40',
    badgeClass: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/30',
  },
  {
    role: 'Tester',
    tagline: 'Verify quality & catch blockers early',
    highlights: [
      'Update QA task progress & leave delay/help notes',
      'Report task-linked blockers for immediate triage',
      'Share standup updates & QA playbooks in Knowledge',
    ],
    accent: 'from-teal-400/20 to-cyan-500/20 border-teal-400/40',
    badgeClass: 'bg-teal-400/15 text-teal-300 border-teal-400/30',
  },
  {
    role: 'Admin',
    tagline: 'Full workspace governance & access control',
    highlights: [
      'Approve, upgrade roles & activate/deactivate members',
      'Assign tasks across Leads, Developers & Testers',
      'Monitor team-wide velocity, blockers & compliance',
    ],
    accent: 'from-indigo-400/20 to-violet-500/20 border-indigo-400/40',
    badgeClass: 'bg-indigo-400/15 text-indigo-300 border-indigo-400/30',
  },
];

const PULSE_MODULES = [
  {
    id: 'tasks',
    title: 'Task Velocity',
    metric: 'Est: 1d 3h · In Progress',
    detail: 'Duration tracking + assignee notes',
    dotClass: 'bg-sky-400',
    floatClass: 'tp-float-slow',
  },
  {
    id: 'standups',
    title: 'Daily Standups',
    metric: 'Asia/Kolkata Sync',
    detail: '1-per-day compliance & blocker links',
    dotClass: 'bg-emerald-400',
    floatClass: 'tp-float-delayed',
  },
  {
    id: 'blockers',
    title: 'Blocker Radar',
    metric: 'Task-Linked Triage',
    detail: 'Auto-flags blocked tasks in real time',
    dotClass: 'bg-rose-400',
    floatClass: 'tp-float-delayed',
  },
  {
    id: 'knowledge',
    title: 'Knowledge Library',
    metric: '1-Click Resolution Docs',
    detail: 'Turn solved blockers into team guides',
    dotClass: 'bg-violet-400',
    floatClass: 'tp-float-slow',
  },
] as const;

export default function LoginForm({ quickProfiles = [] }: LoginFormProps) {
  const router = useRouter();
  const [authTab, setAuthTab] = useState<AuthTab>('signin');

  // Sign In fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Sign Up fields
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signupRole, setSignupRole] = useState<SignupRole>('Developer');
  const [signupDesignation, setSignupDesignation] = useState('');
  const [signupDepartment, setSignupDepartment] = useState('');

  // Status
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [quickLoadingKey, setQuickLoadingKey] = useState<string | null>(null);

  // Hero interactive / animated state
  const [activeRoleIdx, setActiveRoleIdx] = useState(0);
  const [activeModuleIdx, setActiveModuleIdx] = useState(0);
  const [spotlight, setSpotlight] = useState({ x: 50, y: 35 });

  const isBusy = submitting || quickLoadingKey !== null;

  useEffect(() => {
    const roleTimer = window.setInterval(() => {
      setActiveRoleIdx((prev) => (prev + 1) % ROLE_SHOWCASE.length);
    }, 4500);
    const moduleTimer = window.setInterval(() => {
      setActiveModuleIdx((prev) => (prev + 1) % PULSE_MODULES.length);
    }, 2800);
    return () => {
      window.clearInterval(roleTimer);
      window.clearInterval(moduleTimer);
    };
  }, []);

  function switchTab(nextTab: AuthTab) {
    if (isBusy || nextTab === authTab) return;
    setError(null);
    setAuthTab(nextTab);
  }

  function handleHeroMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setSpotlight({ x, y });
  }

  async function executeAuthPost(
    url: string,
    body: Record<string, unknown>,
    fallbackError: string
  ) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || fallbackError);
        return false;
      }

      router.replace('/dashboard');
      router.refresh();
      return true;
    } catch {
      setError('Unable to connect to the server. Please try again.');
      return false;
    }
  }

  async function handleSignInSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    const ok = await executeAuthPost(
      '/api/auth/login',
      { identifier: trimmedEmail.toLowerCase(), password },
      'Invalid email or password.'
    );
    if (!ok) {
      setSubmitting(false);
    }
  }

  async function handleSignUpSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    setError(null);

    const trimmedName = signupName.trim();
    const trimmedEmail = signupEmail.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (signupPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    const ok = await executeAuthPost(
      '/api/auth/register',
      {
        displayName: trimmedName,
        email: trimmedEmail,
        password: signupPassword,
        role: signupRole,
        designation: signupDesignation.trim() || undefined,
        department: signupDepartment.trim() || undefined,
      },
      'Unable to create your account. Please try again.'
    );
    if (!ok) {
      setSubmitting(false);
    }
  }

  async function handleQuickLogin(profile: PublicDemoProfile) {
    if (isBusy) return;
    setError(null);
    setQuickLoadingKey(profile.key);
    const ok = await executeAuthPost(
      '/api/auth/quick-login',
      { profileKey: profile.key },
      `Failed to sign in as ${profile.displayName}.`
    );
    if (!ok) {
      setQuickLoadingKey(null);
    }
  }

  const activeRole = ROLE_SHOWCASE[activeRoleIdx];

  return (
    <div className="min-h-screen bg-[#070D1F] lg:grid lg:grid-cols-[1.15fr_0.85fr]">
      {/* Left Interactive Hero Panel (TeamPulse Engineering Heartbeat) */}
      <div
        onMouseMove={handleHeroMouseMove}
        className="relative overflow-hidden bg-[#070D1F] px-6 py-8 text-white sm:px-10 lg:flex lg:flex-col lg:justify-between lg:px-12 lg:py-10"
      >
        {/* Interactive cursor spotlight + ambient animated orbs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            background: `radial-gradient(560px circle at ${spotlight.x}% ${spotlight.y}%, rgba(56, 189, 248, 0.14), transparent 65%)`,
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-blue-600/20 blur-3xl tp-orb-glow"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-emerald-500/15 blur-3xl tp-orb-glow"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        {/* Top Brand + Live Pulse Header */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <TeamPulseLogo className="h-10 w-10 shadow-lg shadow-blue-500/20" />
            <div>
              <span className="text-lg font-semibold tracking-tight text-white">TeamPulse</span>
              <span className="block text-[11px] font-medium text-slate-400">
                Engineering Operations Workspace
              </span>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            Pulse Live
          </div>
        </div>

        {/* Centerpiece: Headline + SVG Heartbeat Waveform + Role Explorer */}
        <div className="relative z-10 my-8 space-y-6 lg:my-6">
          <div>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-white sm:text-3xl lg:text-4xl">
              Every sprint, standup, and blocker —{' '}
              <span className="bg-gradient-to-r from-sky-400 via-blue-300 to-emerald-300 bg-clip-text text-transparent">
                in one live pulse.
              </span>
            </h1>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-slate-300">
              Assign time-boxed work, collect developer &amp; tester standups, resolve blockers
              faster, and turn fixes into searchable team knowledge.
            </p>
          </div>

          {/* Animated SVG ECG / TeamPulse Telemetry Waveform */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-md">
            <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-slate-400">
              <span className="uppercase tracking-wider text-sky-300">Workspace Heartbeat</span>
              <span>Tasks · Standups · Blockers · Docs</span>
            </div>
            <svg
              viewBox="0 0 640 84"
              fill="none"
              className="h-14 w-full sm:h-16"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="tp-wave-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="50%" stopColor="#818CF8" />
                  <stop offset="100%" stopColor="#34D399" />
                </linearGradient>
              </defs>
              {/* Faint baseline trace */}
              <path
                d="M0 46 L110 46 L132 46 L146 24 L164 68 L182 14 L200 62 L216 46 L310 46 L332 46 L346 28 L362 64 L378 18 L396 58 L412 46 L520 46 L538 30 L554 60 L570 22 L586 46 L640 46"
                stroke="rgba(148,163,184,0.18)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Animated glowing pulse trace */}
              <path
                d="M0 46 L110 46 L132 46 L146 24 L164 68 L182 14 L200 62 L216 46 L310 46 L332 46 L346 28 L362 64 L378 18 L396 58 L412 46 L520 46 L538 30 L554 60 L570 22 L586 46 L640 46"
                stroke="url(#tp-wave-grad)"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="tp-ecg-line"
              />
            </svg>
          </div>

          {/* Interactive Role Pulse Switcher */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Explore Roles:
              </span>
              {ROLE_SHOWCASE.map((item, idx) => {
                const isActive = idx === activeRoleIdx;
                return (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => setActiveRoleIdx(idx)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-all duration-200 ${
                      isActive
                        ? `${item.badgeClass} scale-[1.03] shadow-sm`
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:bg-white/[0.08]'
                    }`}
                  >
                    {item.role}
                  </button>
                );
              })}
            </div>

            <div
              key={activeRole.role}
              className={`tp-auth-enter rounded-2xl border bg-gradient-to-br p-4 backdrop-blur-md ${activeRole.accent}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">{activeRole.role} Flow</span>
                <span className="text-xs text-slate-300">{activeRole.tagline}</span>
              </div>
              <ul className="mt-2.5 grid gap-1.5 text-xs text-slate-200">
                {activeRole.highlights.map((point) => (
                  <li key={point} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Floating Module Pulse Cards (Desktop & Tablet) */}
          <div className="hidden grid-cols-2 gap-3 sm:grid">
            {PULSE_MODULES.map((mod, idx) => {
              const highlighted = idx === activeModuleIdx;
              return (
                <div
                  key={mod.id}
                  onMouseEnter={() => setActiveModuleIdx(idx)}
                  className={`${mod.floatClass} rounded-xl border p-3.5 transition-all duration-300 ${
                    highlighted
                      ? 'border-sky-400/50 bg-white/[0.09] shadow-lg shadow-sky-500/10'
                      : 'border-white/10 bg-white/[0.04] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{mod.title}</span>
                    <span className={`h-2 w-2 rounded-full ${mod.dotClass}`} />
                  </div>
                  <p className="mt-1 text-xs font-medium text-sky-300">{mod.metric}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{mod.detail}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Hero Footer */}
        <div className="relative z-10 hidden items-center justify-between border-t border-white/10 pt-4 text-xs text-slate-400 lg:flex">
          <span>Protected by HttpOnly JWT &amp; CSRF origin checks</span>
          <span>PostgreSQL backed · Asia/Kolkata standups</span>
        </div>
      </div>

      {/* Right Interactive Auth Panel (Sign In & Sign Up) */}
      <div className="flex items-center justify-center bg-[#F6F8FC] px-4 py-10 sm:px-8">
        <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
          {/* Segmented Auth Mode Switcher */}
          <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => switchTab('signin')}
              className={`rounded-lg py-2 text-xs font-semibold transition-all duration-200 ${
                authTab === 'signin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => switchTab('signup')}
              className={`rounded-lg py-2 text-xs font-semibold transition-all duration-200 ${
                authTab === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Create Account
            </button>
          </div>

          <div className="mb-5">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              {authTab === 'signin' ? 'Welcome back' : 'Join your team workspace'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {authTab === 'signin'
                ? 'Sign in to check your assigned tasks, standups, and blockers.'
                : 'Register as a Developer or Tester. Admins manage role upgrades & access.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="tp-auth-enter mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          {authTab === 'signin' ? (
            <div key="signin" className="tp-auth-enter">
              <form onSubmit={handleSignInSubmit} noValidate className="space-y-4">
                <div>
                  <label htmlFor="email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Email address
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isBusy}
                    placeholder="name@teampulse.local"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={isBusy}
                      placeholder="Enter your password"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-3.5 pr-16 text-sm text-slate-900 placeholder:text-slate-400 transition-shadow focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-all hover:-translate-y-0.5 hover:from-blue-700 hover:to-indigo-700 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Signing in...
                    </>
                  ) : (
                    'Sign In to Workspace'
                  )}
                </button>
              </form>

              {quickProfiles.length > 0 && (
                <div className="mt-6 border-t border-slate-100 pt-5">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Quick Profile Login
                    </p>
                    <span className="text-[11px] text-slate-400">1-click switch</span>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {quickProfiles.map((profile) => {
                      const isProfileLoading = quickLoadingKey === profile.key;
                      return (
                        <button
                          key={profile.key}
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickLogin(profile)}
                          className="flex flex-col items-start gap-1 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:border-blue-300 hover:bg-blue-50/60 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <div className="flex w-full items-center justify-between gap-1.5">
                            <span className="truncate text-xs font-semibold text-slate-900">
                              {isProfileLoading ? 'Signing in...' : profile.displayName}
                            </span>
                            <RoleBadge role={profile.role} />
                          </div>
                          <span className="w-full truncate text-[11px] text-slate-500">
                            {profile.email}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form
              key="signup"
              onSubmit={handleSignUpSubmit}
              noValidate
              className="tp-auth-enter space-y-3.5"
            >
              <div>
                <label
                  htmlFor="signup-name"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Full Name *
                </label>
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  disabled={isBusy}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Work Email *
                </label>
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  disabled={isBusy}
                  placeholder="alex@company.com"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Password * (min 6 characters)
                </label>
                <div className="relative">
                  <input
                    id="signup-password"
                    type={showSignupPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={signupPassword}
                    onChange={(e) => setSignupPassword(e.target.value)}
                    disabled={isBusy}
                    placeholder="Create a strong password"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3.5 pr-16 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSignupPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  >
                    {showSignupPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Register As *
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['Developer', 'Tester'] as const).map((roleOption) => {
                    const selected = signupRole === roleOption;
                    return (
                      <button
                        key={roleOption}
                        type="button"
                        disabled={isBusy}
                        onClick={() => setSignupRole(roleOption)}
                        className={`rounded-xl border px-3 py-2 text-left transition-all ${
                          selected
                            ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-slate-900">{roleOption}</span>
                          <RoleBadge role={roleOption} />
                        </div>
                        <span className="mt-0.5 block text-[11px] text-slate-500">
                          {roleOption === 'Developer'
                            ? 'Build tasks & standups'
                            : 'QA testing & blockers'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="signup-designation"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Designation
                  </label>
                  <input
                    id="signup-designation"
                    type="text"
                    value={signupDesignation}
                    onChange={(e) => setSignupDesignation(e.target.value)}
                    disabled={isBusy}
                    placeholder={signupRole === 'Tester' ? 'QA Engineer' : 'Full-Stack Dev'}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label
                    htmlFor="signup-department"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Department
                  </label>
                  <input
                    id="signup-department"
                    type="text"
                    value={signupDepartment}
                    onChange={(e) => setSignupDepartment(e.target.value)}
                    disabled={isBusy}
                    placeholder="Engineering"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition-all hover:-translate-y-0.5 hover:from-blue-700 hover:to-indigo-700 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Creating account...
                  </>
                ) : (
                  'Create Account & Sign In'
                )}
              </button>
            </form>
          )}

          <div className="mt-5 border-t border-slate-100 pt-4 text-center">
            <p className="text-[11px] text-slate-500">
              {authTab === 'signin' ? (
                <>
                  New to the team?{' '}
                  <button
                    type="button"
                    onClick={() => switchTab('signup')}
                    className="font-semibold text-blue-600 hover:underline"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Administrators can upgrade roles or deactivate accounts anytime in{' '}
                  <span className="font-medium text-slate-700">Team Directory</span>.
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
