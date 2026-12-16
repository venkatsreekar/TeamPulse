'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { PublicDemoProfile } from '@/lib/demo-profiles';
import { RoleBadge } from './Badges';
import { TeamPulseLogo } from './Icons';

interface LoginFormProps {
  quickProfiles?: PublicDemoProfile[];
}

export default function LoginForm({ quickProfiles = [] }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [quickLoadingKey, setQuickLoadingKey] = useState<string | null>(null);

  const isBusy = submitting || quickLoadingKey !== null;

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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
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

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F8FC] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-8 shadow-sm">
        <div className="mb-7 flex flex-col items-center text-center">
          <TeamPulseLogo className="mb-3 h-11 w-11" />
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">TeamPulse</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in to your internal engineering workspace
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">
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
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isBusy}
              placeholder="Enter your password"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
            />
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40 disabled:cursor-not-allowed disabled:bg-blue-400"
          >
            {submitting ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Signing in...
              </>
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        {quickProfiles.length > 0 && (
          <div className="mt-6 border-t border-slate-100 pt-5">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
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
                    className="flex flex-col items-start gap-1 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-60"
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

        <div className="mt-6 border-t border-slate-100 pt-4 text-center">
          <p className="text-xs text-slate-500">
            Internal team access only. Accounts are provisioned by an Administrator.
          </p>
        </div>
      </div>
    </div>
  );
}
