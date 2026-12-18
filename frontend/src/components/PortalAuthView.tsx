'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { getDefaultPostAuthRoute } from '@/lib/format';
import AuthPulseStage from './AuthPulseStage';
import { EyeIcon, EyeOffIcon, TeamPulseLogo } from './Icons';
import LoginPulseBackdrop from './LoginPulseBackdrop';

export type PortalAuthVariant =
  | 'manager-login'
  | 'manager-signup'
  | 'resource-login'
  | 'resource-signup';

interface InvitePreview {
  valid: boolean;
  email: string;
  invitedRole: 'MANAGER' | 'RESOURCE';
  displayName: string | null;
  designation: string | null;
  department: string | null;
  expiresAt: string;
  company: {
    name: string;
    slug: string;
  };
}

export default function PortalAuthView({ variant }: { variant: PortalAuthVariant }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get('token') ?? '';

  const isManagerPortal = variant === 'manager-login' || variant === 'manager-signup';
  const isSignup = variant === 'manager-signup' || variant === 'resource-signup';
  const isResourceSignup = variant === 'resource-signup';

  const [token, setToken] = useState(initialToken);
  const [invitePreview, setInvitePreview] = useState<InvitePreview | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [companyName, setCompanyName] = useState('');
  const [companySlug, setCompanySlug] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isManagerInviteMode = variant === 'manager-signup' && token.trim().length > 0;

  useEffect(() => {
    if (!isSignup) return;
    const trimmed = token.trim();
    if (!trimmed) return;

    let cancelled = false;
    Promise.resolve().then(async () => {
      if (cancelled) return;
      setInviteLoading(true);
      setInviteError(null);
      try {
        const res = await fetch(`/api/company/invitations/validate?token=${encodeURIComponent(trimmed)}`, {
          cache: 'no-store',
        });
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !json.data) {
          setInvitePreview(null);
          setInviteError(json.error || 'Invalid or expired invitation token');
          return;
        }
        const preview = json.data as InvitePreview;
        setInvitePreview(preview);
        setEmail(preview.email);
        if (preview.displayName) setDisplayName((prev) => prev || preview.displayName || '');
        if (preview.designation) setDesignation((prev) => prev || preview.designation || '');
        if (preview.department) setDepartment((prev) => prev || preview.department || '');
      } catch {
        if (!cancelled) {
          setInvitePreview(null);
          setInviteError('Unable to validate invitation right now');
        }
      } finally {
        if (!cancelled) setInviteLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [token, isSignup]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      let url = '';
      let body: Record<string, unknown> = {};

      if (variant === 'manager-login') {
        url = '/api/auth/manager/login';
        body = { identifier: email.trim(), password };
      } else if (variant === 'resource-login') {
        url = '/api/auth/resource/login';
        body = { identifier: email.trim(), password };
      } else if (variant === 'manager-signup') {
        if (isManagerInviteMode) {
          url = '/api/auth/manager/invite-signup';
          body = {
            token: token.trim(),
            displayName: displayName.trim(),
            email: email.trim(),
            password,
            designation: designation.trim(),
            department: department.trim(),
          };
        } else {
          url = '/api/auth/manager/signup';
          body = {
            companyName: companyName.trim(),
            companySlug: companySlug.trim() || undefined,
            displayName: displayName.trim(),
            email: email.trim(),
            password,
            designation: designation.trim(),
            department: department.trim(),
          };
        }
      } else if (variant === 'resource-signup') {
        url = '/api/auth/resource/signup';
        body = {
          token: token.trim(),
          displayName: displayName.trim(),
          email: email.trim(),
          password,
          designation: designation.trim(),
          department: department.trim(),
        };
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || 'Authentication request failed');
        return;
      }

      const targetRoute = getDefaultPostAuthRoute(payload.user);
      router.replace(targetRoute);
      router.refresh();
    } catch {
      setError('Unable to reach TeamPulse server');
    } finally {
      setSubmitting(false);
    }
  }

  const title =
    variant === 'manager-login'
      ? 'Manager Portal'
      : variant === 'manager-signup'
        ? isManagerInviteMode
          ? 'Accept Manager Invite'
          : 'Create Company Workspace'
        : variant === 'resource-login'
          ? 'Resource Portal'
          : 'Join Company as Resource';

  const subtitle =
    variant === 'manager-login'
      ? 'Sign in as Primary Owner or Manager'
      : variant === 'manager-signup'
        ? isManagerInviteMode
          ? 'Complete your invited Manager account setup'
          : 'Register your company and Primary Owner account'
        : variant === 'resource-login'
          ? 'Sign in to your company Resource workspace'
          : 'Register using your company invitation token';

  const inputShell =
    'relative h-[42px] w-full overflow-hidden rounded-xl border border-blue-200/70 bg-blue-100/40 transition-[border-color,box-shadow,background-color] duration-150 ease-out hover:border-blue-300/80 focus-within:border-blue-600 focus-within:ring-4 focus-within:ring-blue-500/15';

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[#eef3fb] via-[#e4ecf8] to-[#dae5f6] text-slate-900">
      <LoginPulseBackdrop />
      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid w-full max-w-[980px] overflow-hidden rounded-[28px] border border-white/80 bg-white/75 shadow-[0_24px_60px_-16px_rgba(15,23,42,0.12)] backdrop-blur-xl lg:grid-cols-[1.05fr_1fr]">
          {/* Left visual stage */}
          <div className="hidden flex-col justify-between bg-gradient-to-br from-blue-600/10 via-indigo-500/5 to-transparent p-8 lg:flex">
            <div className="flex items-center gap-2.5">
              <TeamPulseLogo className="h-9 w-9" />
              <div>
                <span className="block text-base font-semibold tracking-tight text-slate-900">
                  TeamPulse 2.0
                </span>
                <span className="block text-xs font-medium text-blue-700">
                  {isManagerPortal ? 'Manager & Owner Portal' : 'Resource Workspace Portal'}
                </span>
              </div>
            </div>

            <div className="relative my-4 h-[160px] w-full">
              <AuthPulseStage
                mode={isSignup ? 'signup' : 'login'}
                variant={isManagerPortal ? 'manager' : 'resource'}
              />
            </div>

            <div className="rounded-2xl border border-white/70 bg-white/60 p-4 text-xs text-slate-600 backdrop-blur-md">
              <p className="font-semibold text-slate-800">
                {isManagerPortal ? 'Company & Leadership Access' : 'Resource Portal Access'}
              </p>
              <p className="mt-1">
                {isManagerPortal
                  ? 'Primary Owners and Managers sign in here to manage company workspaces, teams, and invitations.'
                  : 'Resources sign in here. New resources require an active company invitation.'}
              </p>
            </div>
          </div>

          {/* Right form card */}
          <div className="flex flex-col justify-center p-6 sm:p-9">
            <div className="mb-5 flex items-center justify-between lg:hidden">
              <div className="flex items-center gap-2">
                <TeamPulseLogo className="h-8 w-8" />
                <span className="text-sm font-semibold text-slate-900">TeamPulse 2.0</span>
              </div>
              <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                {isManagerPortal ? 'Manager Portal' : 'Resource Portal'}
              </span>
            </div>

            <div className="mb-5 flex gap-2 rounded-xl bg-slate-100/90 p-1 text-xs font-semibold">
              <Link
                href={isManagerPortal ? '/manager/login' : '/resource/login'}
                className={`flex-1 rounded-lg py-2 text-center transition ${
                  !isSignup ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Sign In
              </Link>
              <Link
                href={isManagerPortal ? '/manager/signup' : '/resource/signup'}
                className={`flex-1 rounded-lg py-2 text-center transition ${
                  isSignup ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {isManagerPortal ? 'Create Company' : 'Accept Invite'}
              </Link>
            </div>

            <h1 className="text-xl font-bold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">{subtitle}</p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
              {(isResourceSignup || (variant === 'manager-signup' && initialToken)) && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Invitation Token
                  </label>
                  <div className={inputShell}>
                    <input
                      type="text"
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      placeholder="Paste your company invitation token"
                      required={isResourceSignup}
                      className="h-full w-full bg-transparent px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                    />
                  </div>
                  {inviteLoading && (
                    <p className="mt-1 text-xs text-slate-500">Validating invitation...</p>
                  )}
                  {inviteError && (
                    <p className="mt-1 text-xs font-medium text-rose-600">{inviteError}</p>
                  )}
                  {invitePreview && (
                    <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-800">
                      Invited to <span className="font-semibold">{invitePreview.company.name}</span>{' '}
                      as <span className="font-semibold">{invitePreview.invitedRole}</span>
                    </div>
                  )}
                </div>
              )}

              {variant === 'manager-signup' && !isManagerInviteMode && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Company Name
                    </label>
                    <div className={inputShell}>
                      <input
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Enter company name"
                        required
                        className="h-full w-full bg-transparent px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Company Slug (optional)
                    </label>
                    <div className={inputShell}>
                      <input
                        type="text"
                        value={companySlug}
                        onChange={(e) => setCompanySlug(e.target.value)}
                        placeholder="Enter company slug (optional)"
                        className="h-full w-full bg-transparent px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                </div>
              )}

              {isSignup && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <div className={inputShell}>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Enter your full name"
                      required
                      className="h-full w-full bg-transparent px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Work Email
                </label>
                <div className={inputShell}>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email"
                    required
                    readOnly={Boolean(invitePreview)}
                    className="h-full w-full bg-transparent px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 read-only:opacity-75"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Password
                </label>
                <div className={inputShell}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password (min 6 characters)"
                    required
                    minLength={isSignup ? 6 : 1}
                    className="h-full w-full bg-transparent pl-3.5 pr-10 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800"
                  >
                    {showPassword ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {isSignup && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Designation (optional)
                    </label>
                    <div className={inputShell}>
                      <input
                        type="text"
                        value={designation}
                        onChange={(e) => setDesignation(e.target.value)}
                        placeholder="Enter designation (optional)"
                        className="h-full w-full bg-transparent px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Department (optional)
                    </label>
                    <div className={inputShell}>
                      <input
                        type="text"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        placeholder="Enter department (optional)"
                        className="h-full w-full bg-transparent px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 h-11 w-full rounded-xl bg-blue-600 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? 'Processing...'
                  : isSignup
                    ? isManagerPortal
                      ? isManagerInviteMode
                        ? 'Complete Manager Setup'
                        : 'Create Company & Owner Account'
                      : 'Complete Resource Registration'
                    : isManagerPortal
                      ? 'Sign In to Manager Portal'
                      : 'Sign In to Resource Portal'}
              </button>
            </form>

            <div className="mt-6 border-t border-slate-200/80 pt-4 text-center text-xs text-slate-500">
              {isManagerPortal ? (
                <>
                  Joining as a team Resource?{' '}
                  <Link href="/resource/login" className="font-semibold text-blue-600 hover:underline">
                    Go to Resource Portal
                  </Link>
                </>
              ) : (
                <>
                  Are you a Primary Owner or Manager?{' '}
                  <Link href="/manager/login" className="font-semibold text-blue-600 hover:underline">
                    Go to Manager Portal
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
