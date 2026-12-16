'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthCharacterStage, { type AuthTabMode } from './AuthCharacterStage';
import { EyeIcon, EyeOffIcon, TeamPulseLogo } from './Icons';
import LoginPulseBackdrop from './LoginPulseBackdrop';

type AuthMode = AuthTabMode;
type SignupStep = 1 | 2;

export default function LoginForm() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('login');
  const [signupStep, setSignupStep] = useState<SignupStep>(1);
  const [displayedMode, setDisplayedMode] = useState<AuthMode>('login');
  const [displayedStep, setDisplayedStep] = useState<SignupStep>(1);
  const [contentVisible, setContentVisible] = useState(true);
  const [stepVisible, setStepVisible] = useState(true);
  const transitionTimerRef = useRef<number | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isBusy = submitting;
  const isSignUp = mode === 'signup';
  const isDisplayedSignUp = displayedMode === 'signup';
  const fadeTextClass = `transition-opacity motion-reduce:transition-none ${
    contentVisible ? 'opacity-100 duration-[240ms] ease-out' : 'opacity-0 duration-[160ms] ease-in'
  }`;
  const fadeStepClass = `transition-opacity motion-reduce:transition-none ${
    stepVisible ? 'opacity-100 duration-[240ms] ease-out' : 'opacity-0 duration-[160ms] ease-in'
  }`;
  const constantInputShellClass =
    'relative h-[42px] w-full overflow-hidden rounded-xl border border-blue-200/70 bg-blue-100/40 transition-[border-color,box-shadow,background-color] duration-150 ease-out hover:border-blue-300/80 hover:bg-blue-100/50 focus-within:border-blue-600 focus-within:bg-blue-100/55 focus-within:ring-4 focus-within:ring-blue-500/15';

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  function scheduleContentSwap(nextMode: AuthMode, nextStep: SignupStep) {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      setDisplayedMode(nextMode);
      setDisplayedStep(nextStep);
      setContentVisible(true);
      setStepVisible(true);
      return;
    }

    const involvesProfileStep =
      (displayedMode === 'signup' && displayedStep === 2) ||
      (nextMode === 'signup' && nextStep === 2);

    setContentVisible(false);
    if (involvesProfileStep) {
      setStepVisible(false);
    }

    transitionTimerRef.current = window.setTimeout(() => {
      setDisplayedMode(nextMode);
      setDisplayedStep(nextStep);
      setContentVisible(true);
      setStepVisible(true);
      transitionTimerRef.current = null;
    }, 190);
  }

  function switchMode(nextMode: AuthMode) {
    if (isBusy || nextMode === mode) return;
    setMode(nextMode);
    setSignupStep(1);
    setError(null);
    scheduleContentSwap(nextMode, 1);
  }

  function goToSignupStep(nextStep: SignupStep) {
    setSignupStep(nextStep);
    setError(null);
    scheduleContentSwap('signup', nextStep);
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

    if (isSignUp && signupStep === 1) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      goToSignupStep(2);
      return;
    }

    const trimmedName = displayName.trim();
    if (isSignUp && (!trimmedName || trimmedName.length < 2)) {
      setError('Full name must be at least 2 characters.');
      return;
    }

    setSubmitting(true);
    const ok = isSignUp
      ? await executeAuthPost(
          '/api/auth/register',
          {
            displayName: trimmedName,
            email: trimmedEmail.toLowerCase(),
            password,
            ...(designation.trim() ? { designation: designation.trim() } : {}),
            ...(department.trim() ? { department: department.trim() } : {}),
          },
          'Unable to create account.'
        )
      : await executeAuthPost(
          '/api/auth/login',
          { identifier: trimmedEmail.toLowerCase(), password },
          'Invalid email or password.'
        );
    if (!ok) {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#E4ECF8] px-4 py-12">
      <LoginPulseBackdrop />

      {/* Stationary, centered frosted-glass auth card */}
      <div className="tp-card-fade relative z-10 w-full max-w-[408px] rounded-2xl border border-white/75 bg-gradient-to-br from-white/35 via-white/22 to-blue-50/15 p-8 shadow-[0_20px_50px_-14px_rgba(30,58,138,0.16)] backdrop-blur-[8px] backdrop-saturate-150 sm:p-9">
        <div className="mb-6 flex flex-col items-center text-center">
          <TeamPulseLogo animated className="mb-4 h-11 w-11" />
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900">
            TeamPulse
          </h1>
          <p className={`mt-1.5 text-[13px] leading-[18px] text-slate-600 ${fadeTextClass}`}>
            {isDisplayedSignUp
              ? displayedStep === 1
                ? 'Step 1 of 2 · Account credentials'
                : 'Step 2 of 2 · Profile details'
              : 'Internal engineering workspace'}
          </p>
        </div>

        {/* Compact Horizontal Glassmorphism Switcher: Sign Up (Left) | Shared 3D Door | Login (Right) */}
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="relative mb-5 grid h-[42px] grid-cols-2 overflow-hidden rounded-xl border border-white/75 bg-gradient-to-b from-white/45 via-white/28 to-blue-50/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-sm sm:h-[44px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isSignUp}
            onClick={() => switchMode('signup')}
            disabled={isBusy}
            className={`tp-tab-dotted-label relative z-0 flex h-full items-center justify-center bg-transparent pr-5 text-[14px] transition-colors duration-200 focus:outline-none motion-reduce:transition-none sm:pr-7 ${
              isSignUp
                ? 'font-black text-slate-950'
                : 'font-normal text-slate-500 hover:text-slate-800'
            }`}
          >
            Sign Up
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isSignUp}
            onClick={() => switchMode('login')}
            disabled={isBusy}
            className={`tp-tab-dotted-label relative z-0 flex h-full items-center justify-center bg-transparent pl-5 text-[14px] transition-colors duration-200 focus:outline-none motion-reduce:transition-none sm:pl-7 ${
              !isSignUp
                ? 'font-black text-slate-950'
                : 'font-normal text-slate-500 hover:text-slate-800'
            }`}
          >
            Login
          </button>
          <AuthCharacterStage mode={mode} />
        </div>

        {error && (
          <div
            role="alert"
            className="tp-alert-fade mb-5 rounded-xl border border-rose-200/90 bg-rose-50/90 px-3.5 py-2.5 text-[13px] leading-snug text-rose-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {!isDisplayedSignUp || displayedStep === 1 ? (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="email"
                  className={`mb-1.5 block text-[13px] leading-[18px] font-medium text-slate-700 ${fadeStepClass}`}
                >
                  Email address
                </label>
                <div className={constantInputShellClass}>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isBusy}
                    placeholder="name@teampulse.local"
                    className={`tp-glass-input h-full w-full rounded-xl bg-transparent px-3.5 text-[14px] text-slate-900 placeholder:text-slate-500/80 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100/50 disabled:text-slate-400 ${fadeStepClass}`}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="password"
                  className={`mb-1.5 block text-[13px] leading-[18px] font-medium text-slate-700 ${fadeStepClass}`}
                >
                  Password
                </label>
                <div className={constantInputShellClass}>
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={isDisplayedSignUp ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isBusy}
                    placeholder=""
                    className={`tp-glass-input h-full w-full rounded-xl bg-transparent pl-3.5 pr-11 text-[14px] text-slate-900 placeholder:text-slate-500/80 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100/50 disabled:text-slate-400 ${fadeStepClass}`}
                  />
                  {!password && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-y-0 left-3.5 right-11 flex items-center truncate text-[14px] text-slate-500/80 ${fadeTextClass}`}
                    >
                      {isDisplayedSignUp ? 'Minimum 6 characters' : 'Enter your password'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={isBusy}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition-[color,background-color,opacity] duration-150 ease-out hover:bg-white/60 hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:opacity-50 ${fadeStepClass}`}
                  >
                    {showPassword ? (
                      <EyeOffIcon className="h-4 w-4 transition-opacity duration-150" />
                    ) : (
                      <EyeIcon className="h-4 w-4 transition-opacity duration-150" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-[13.5px] font-medium text-white shadow-[0_6px_18px_-4px_rgba(37,99,235,0.42)] transition-[background-color,box-shadow] duration-150 ease-out hover:bg-blue-700 hover:shadow-[0_8px_22px_-4px_rgba(37,99,235,0.5)] active:bg-blue-800 active:shadow-none focus:outline-none focus:ring-4 focus:ring-blue-500/25 disabled:cursor-not-allowed disabled:bg-blue-400 disabled:shadow-none"
              >
                <span className={`inline-flex items-center gap-2 ${fadeTextClass}`}>
                  {submitting ? (
                    <>
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/90 border-t-transparent" />
                      Logging in...
                    </>
                  ) : isDisplayedSignUp ? (
                    'Continue'
                  ) : (
                    'Login'
                  )}
                </span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="displayName"
                  className={`mb-1.5 block text-[13px] leading-[18px] font-medium text-slate-700 ${fadeTextClass}`}
                >
                  Full name
                </label>
                <div className={constantInputShellClass}>
                  <input
                    id="displayName"
                    name="displayName"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    disabled={isBusy}
                    placeholder="Rohan Kulkarni"
                    className={`tp-glass-input h-full w-full rounded-xl bg-transparent px-3.5 text-[14px] text-slate-900 placeholder:text-slate-500/80 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100/50 disabled:text-slate-400 ${fadeTextClass}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="designation"
                    className={`mb-1.5 block text-[13px] leading-[18px] font-medium text-slate-700 ${fadeTextClass}`}
                  >
                    Job title
                  </label>
                  <div className={constantInputShellClass}>
                    <input
                      id="designation"
                      name="designation"
                      type="text"
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      disabled={isBusy}
                      placeholder="Optional"
                      className={`tp-glass-input h-full w-full rounded-xl bg-transparent px-3 text-[14px] text-slate-900 placeholder:text-slate-500/80 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100/50 disabled:text-slate-400 ${fadeTextClass}`}
                    />
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="department"
                    className={`mb-1.5 block text-[13px] leading-[18px] font-medium text-slate-700 ${fadeTextClass}`}
                  >
                    Department
                  </label>
                  <div className={constantInputShellClass}>
                    <input
                      id="department"
                      name="department"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      disabled={isBusy}
                      placeholder="Optional"
                      className={`tp-glass-input h-full w-full rounded-xl bg-transparent px-3 text-[14px] text-slate-900 placeholder:text-slate-500/80 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100/50 disabled:text-slate-400 ${fadeTextClass}`}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => goToSignupStep(1)}
                  disabled={isBusy}
                  className="flex h-10 items-center justify-center rounded-xl border border-white/75 bg-white/55 px-4 text-[13.5px] font-medium text-slate-700 transition-colors duration-150 hover:bg-white/80 hover:text-slate-900 focus:outline-none focus:ring-4 focus:ring-blue-500/15 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className={fadeTextClass}>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-[13.5px] font-medium text-white shadow-[0_6px_18px_-4px_rgba(37,99,235,0.42)] transition-[background-color,box-shadow] duration-150 ease-out hover:bg-blue-700 hover:shadow-[0_8px_22px_-4px_rgba(37,99,235,0.5)] active:bg-blue-800 active:shadow-none focus:outline-none focus:ring-4 focus:ring-blue-500/25 disabled:cursor-not-allowed disabled:bg-blue-400 disabled:shadow-none"
                >
                  <span className={`inline-flex items-center gap-2 ${fadeTextClass}`}>
                    {submitting ? (
                      <>
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/90 border-t-transparent" />
                        Creating account...
                      </>
                    ) : (
                      'Create Account'
                    )}
                  </span>
                </button>
              </div>
            </div>
          )}
        </form>

        <div className="mt-6 border-t border-white/45 pt-5 text-center space-y-2">
          <p className={`text-[12.5px] leading-[18px] text-slate-600 ${fadeTextClass}`}>
            {isDisplayedSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              type="button"
              onClick={() => switchMode(isDisplayedSignUp ? 'login' : 'signup')}
              disabled={isBusy}
              className="font-semibold text-blue-700 hover:underline disabled:opacity-60"
            >
              {isDisplayedSignUp ? 'Login' : 'Sign up'}
            </button>
          </p>
          <p className={`text-[11.5px] leading-[16px] text-slate-600/80 ${fadeTextClass}`}>
            {isDisplayedSignUp
              ? 'New users join as Developer · Admins manage roles.'
              : 'Workspace access & roles managed by Admins.'}
          </p>
        </div>
      </div>
    </div>
  );
}
