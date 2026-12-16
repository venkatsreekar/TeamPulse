'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { EyeIcon, EyeOffIcon, TeamPulseLogo } from './Icons';
import LoginPulseBackdrop from './LoginPulseBackdrop';

export default function LoginForm() {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isBusy = submitting;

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

  return (
    <div
      ref={containerRef}
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F8F9FB] px-4 py-12"
    >
      <LoginPulseBackdrop containerRef={containerRef} />

      {/* Stationary, centered login card */}
      <div className="tp-card-fade relative z-10 w-full max-w-[408px] rounded-[14px] border border-slate-200/85 bg-white p-8 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_12px_32px_-8px_rgba(15,23,42,0.08)] ring-1 ring-slate-950/[0.03] sm:p-9">
        <div className="mb-7 flex flex-col items-center text-center">
          <TeamPulseLogo animated className="mb-4 h-10 w-10" />
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-950">
            TeamPulse
          </h1>
          <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-500">
            Sign in to your internal engineering workspace
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="tp-alert-fade mb-5 rounded-[10px] border border-rose-200/90 bg-rose-50/90 px-3.5 py-2.5 text-[13px] leading-snug text-rose-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-[13px] font-medium text-slate-700"
            >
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
              className="w-full rounded-[10px] border border-slate-200 bg-slate-50/55 px-3.5 py-2.5 text-[14px] text-slate-900 placeholder:text-slate-400 transition-[border-color,box-shadow,background-color] duration-150 ease-out hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-blue-600/12 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-[13px] font-medium text-slate-700"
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
                className="w-full rounded-[10px] border border-slate-200 bg-slate-50/55 py-2.5 pl-3.5 pr-11 text-[14px] text-slate-900 placeholder:text-slate-400 transition-[border-color,box-shadow,background-color] duration-150 ease-out hover:border-slate-300 hover:bg-white focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-blue-600/12 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={isBusy}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition-colors duration-150 ease-out hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:opacity-50"
              >
                {showPassword ? (
                  <EyeOffIcon className="h-4 w-4" />
                ) : (
                  <EyeIcon className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-blue-600 px-4 text-[13.5px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(15,23,42,0.08)] transition-all duration-150 ease-out hover:bg-blue-700 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_4px_12px_rgba(37,99,235,0.26)] active:bg-blue-800 active:shadow-[inset_0_1px_2px_rgba(15,23,42,0.2)] focus:outline-none focus:ring-[3px] focus:ring-blue-600/25 disabled:cursor-not-allowed disabled:bg-blue-400 disabled:shadow-none"
          >
            {submitting ? (
              <>
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/90 border-t-transparent" />
                Signing in...
              </>
            ) : (
              'Sign In'
            )}
          </button>
        </form>

        <div className="mt-6 border-t border-slate-100 pt-5 text-center">
          <p className="text-[12px] text-slate-400">
            Internal team access only. Accounts are provisioned by an Administrator.
          </p>
        </div>
      </div>
    </div>
  );
}
