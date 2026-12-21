'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type {
  BillingCycle,
  DemoPaymentTransactionSummary,
  PlanCode,
  SanitizedUser,
  ServerPlanDefinition,
  SubscriptionSummary,
} from '@/types/teampulse';

export default function OnboardingCheckoutView({ user }: { user: SanitizedUser }) {
  const router = useRouter();

  const [plans, setPlans] = useState<ServerPlanDefinition[]>([]);
  const [notice, setNotice] = useState('Demo Payment — No real money will be charged.');
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null);
  const [transactions, setTransactions] = useState<DemoPaymentTransactionSummary[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<PlanCode>('FREE_TRIAL');
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>('TRIAL_14_DAYS');
  const [checkoutStep, setCheckoutStep] = useState<'select' | 'checkout'>('select');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [successModal, setSuccessModal] = useState<{
    planName: string;
    billingCycle: string;
    amountLabel: string;
    transactionRef: string | null;
  } | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [plansRes, currentRes] = await Promise.all([
        fetch('/api/subscriptions/plans', { cache: 'no-store' }),
        fetch('/api/subscriptions/current', { cache: 'no-store' }),
      ]);
      if (currentRes.status === 401) {
        router.replace('/manager/login');
        router.refresh();
        return;
      }

      const plansJson = await plansRes.json().catch(() => ({}));
      const currentJson = await currentRes.json().catch(() => ({}));

      if (Array.isArray(plansJson.data)) {
        setPlans(plansJson.data);
      }
      if (typeof plansJson.notice === 'string') {
        setNotice(plansJson.notice);
      }
      if (currentRes.ok && currentJson.data) {
        const sub = currentJson.data.subscription as SubscriptionSummary | null;
        setSubscription(sub);
        setTransactions(
          Array.isArray(currentJson.data.transactions) ? currentJson.data.transactions : []
        );
        // Recover interrupted onboarding state
        if (sub && sub.status === 'PENDING_PAYMENT') {
          setSelectedPlan(sub.planCode);
          setSelectedCycle(sub.billingCycle);
          setCheckoutStep('checkout');
        }
      }
    } catch {
      setError('Unable to load subscription plans');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(() => loadState());
  }, [loadState]);

  function handleChoosePlan(plan: ServerPlanDefinition) {
    setSelectedPlan(plan.planCode);
    setSelectedCycle(plan.cycles[0].billingCycle);
    setError(null);
    setFeedback(null);
  }

  async function handleSelectPlanSubmit() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/onboarding/select-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planCode: selectedPlan,
          billingCycle: selectedCycle,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to select plan');
        return;
      }
      setSubscription(json.data?.subscription ?? null);
      if (json.data?.requiresCheckout) {
        setCheckoutStep('checkout');
      } else {
        router.replace('/manager/dashboard');
        router.refresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSimulateCheckout(simulateOutcome: 'SUCCESS' | 'FAIL') {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    const idempotencyKey = `ui-${selectedPlan}-${selectedCycle}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    try {
      const res = await fetch('/api/onboarding/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planCode: selectedPlan,
          billingCycle: selectedCycle,
          simulateOutcome,
          idempotencyKey,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          `${json.error || 'Simulated payment failed'} (${json.data?.transaction?.transactionRef ?? 'no ref'})`
        );
        await loadState();
        return;
      }

      setFeedback('Demo payment succeeded and workspace is now active!');
      const tx = json.data?.transaction as DemoPaymentTransactionSummary | undefined;
      const planLabel = activePlanObj?.planName ?? subscription?.planName ?? selectedPlan;
      const amtLabel =
        tx && tx.currency != null && tx.amount != null
          ? `${tx.currency} ${tx.amount}`
          : activeCycleObj
            ? `${activeCycleObj.currency} ${activeCycleObj.amount}`
            : '—';
      setSuccessModal({
        planName: planLabel,
        billingCycle: selectedCycle,
        amountLabel: amtLabel,
        transactionRef: tx?.transactionRef ?? null,
      });
      await loadState();
    } finally {
      setSubmitting(false);
    }
  }

  const activePlanObj = plans.find((p) => p.planCode === selectedPlan) ?? null;
  const activeCycleObj =
    activePlanObj?.cycles.find((c) => c.billingCycle === selectedCycle) ??
    activePlanObj?.cycles[0] ??
    null;
  const isAlreadyActivePlan = Boolean(
    subscription &&
      subscription.status === 'ACTIVE' &&
      subscription.planCode === selectedPlan &&
      subscription.billingCycle === selectedCycle
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
              {user.company?.status === 'ACTIVE' ? 'Plan Management' : 'Workspace Pending Activation'}
            </span>
            <h2 className="mt-2 text-xl font-bold text-slate-900">
              {user.company?.name} — Subscription Onboarding
            </h2>
            <p className="mt-1 text-xs text-slate-500">{notice}</p>
          </div>
          {user.company?.status === 'ACTIVE' && (
            <button
              type="button"
              onClick={() => router.push('/company')}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Back to Company
            </button>
          )}
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="rounded-3xl border border-white/80 bg-white/80 p-8 text-sm text-slate-500">
          Loading plans...
        </div>
      ) : checkoutStep === 'select' ? (
        <section className="space-y-5 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
          <h3 className="text-base font-bold text-slate-900">Step 1: Choose a Demo Plan</h3>
          <div className="grid gap-4 md:grid-cols-3">
            {plans.map((plan) => {
              const isSelected = selectedPlan === plan.planCode;
              return (
                <button
                  key={plan.planCode}
                  type="button"
                  onClick={() => handleChoosePlan(plan)}
                  className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                      : 'border-slate-200 bg-white hover:border-blue-300'
                  }`}
                >
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                      {plan.planCode}
                    </span>
                    <h4 className="mt-1 text-base font-bold text-slate-900">{plan.planName}</h4>
                    <p className="mt-1.5 text-xs text-slate-600">{plan.description}</p>
                  </div>
                  <div className="mt-4 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-800">
                    {plan.requiresCheckout ? 'Requires Demo Checkout' : 'Instant 14-Day Activation'}
                  </div>
                </button>
              );
            })}
          </div>

          {activePlanObj && activePlanObj.cycles.length > 1 && (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold text-slate-700">Billing Cycle:</span>
              {activePlanObj.cycles.map((c) => (
                <button
                  key={c.billingCycle}
                  type="button"
                  onClick={() => setSelectedCycle(c.billingCycle)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    selectedCycle === c.billingCycle
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={handleSelectPlanSubmit}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {submitting
                ? 'Processing...'
                : activePlanObj?.requiresCheckout
                  ? 'Continue to Demo Checkout'
                  : 'Activate Free Trial'}
            </button>
          </div>
        </section>
      ) : (
        <section className="space-y-5 rounded-3xl border border-white/80 bg-white/85 p-6 shadow-sm backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">Step 2: Mock Payment Checkout</h3>
            <button
              type="button"
              onClick={() => setCheckoutStep('select')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Change Plan
            </button>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs font-semibold text-amber-900">
            {notice} No real card details are collected or stored.
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Selected Plan</span>
              <span className="font-semibold text-slate-900">
                {activePlanObj?.planName ?? subscription?.planName} ({selectedCycle})
              </span>
            </div>
            <div className="mt-2 flex justify-between">
              <span className="text-slate-600">Demo Amount</span>
              <span className="font-bold text-slate-900">
                {activeCycleObj ? `${activeCycleObj.currency} ${activeCycleObj.amount}` : '—'}
              </span>
            </div>
          </div>

          {isAlreadyActivePlan && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 text-xs font-semibold text-emerald-800">
              This plan ({activePlanObj?.planName ?? subscription?.planName} — {selectedCycle}) is already active for your company. Choose a different plan or billing cycle to test another demo checkout.
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={submitting || isAlreadyActivePlan}
              onClick={() => handleSimulateCheckout('SUCCESS')}
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting
                ? 'Simulating...'
                : isAlreadyActivePlan
                  ? 'Plan Already Active'
                  : 'Simulate Successful Payment'}
            </button>
            <button
              type="button"
              disabled={submitting || isAlreadyActivePlan}
              onClick={() => handleSimulateCheckout('FAIL')}
              className="rounded-xl border border-rose-300 bg-rose-50 px-5 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Simulate Failed Payment
            </button>
          </div>

          {transactions.length > 0 && (
            <div className="border-t border-slate-200 pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Recent Demo Payment Attempts
              </h4>
              <div className="mt-2 space-y-1.5 text-xs">
                {transactions.slice(0, 5).map((t) => (
                  <div
                    key={t.transactionRef}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2"
                  >
                    <span className="font-mono text-slate-700">{t.transactionRef}</span>
                    <span
                      className={`font-semibold ${
                        t.status === 'SUCCEEDED' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {t.status} ({t.currency} {t.amount})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {successModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="payment-success-title"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <svg
                className="h-8 w-8"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </div>
            <h3 id="payment-success-title" className="mt-4 text-xl font-bold text-slate-900">
              Payment Successful!
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Demo Payment — No real money was charged. Your workspace is now active.
            </p>

            <div className="mt-5 space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Plan</span>
                <span className="font-semibold text-slate-900">
                  {successModal.planName} ({successModal.billingCycle})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Demo Amount</span>
                <span className="font-semibold text-slate-900">{successModal.amountLabel}</span>
              </div>
              {successModal.transactionRef && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Reference</span>
                  <span className="font-mono font-medium text-slate-700">
                    {successModal.transactionRef}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  setSuccessModal(null);
                  router.replace('/manager/dashboard');
                  router.refresh();
                }}
                className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
              >
                Go to Dashboard
              </button>
              <button
                type="button"
                onClick={() => {
                  setSuccessModal(null);
                  router.replace('/company');
                  router.refresh();
                }}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Back to Company
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
