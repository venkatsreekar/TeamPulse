import { errors } from '@strapi/utils';

const { ValidationError } = errors;

export const PLAN_CODES = ['FREE_TRIAL', 'PRO_DEMO', 'ENTERPRISE_DEMO'] as const;
export type PlanCode = (typeof PLAN_CODES)[number];

export const BILLING_CYCLES = ['TRIAL_14_DAYS', 'MONTHLY', 'YEARLY'] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const SUBSCRIPTION_STATUSES = ['PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'CANCELLED'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export interface PlanCyclePricing {
  billingCycle: BillingCycle;
  amount: number;
  currency: 'INR';
  durationDays: number;
  label: string;
}

export interface ServerPlanDefinition {
  planCode: PlanCode;
  planName: string;
  description: string;
  requiresCheckout: boolean;
  isDemoOnly: true;
  cycles: PlanCyclePricing[];
}

export const DEMO_PAYMENT_NOTICE = 'Demo Payment — No real money will be charged.';

export const SERVER_PLAN_CATALOG: Record<PlanCode, ServerPlanDefinition> = {
  FREE_TRIAL: {
    planCode: 'FREE_TRIAL',
    planName: 'Free Trial (Demo)',
    description: '14-day demo workspace trial with immediate activation and no payment required.',
    requiresCheckout: false,
    isDemoOnly: true,
    cycles: [
      {
        billingCycle: 'TRIAL_14_DAYS',
        amount: 0,
        currency: 'INR',
        durationDays: 14,
        label: '14-Day Trial (Free)',
      },
    ],
  },
  PRO_DEMO: {
    planCode: 'PRO_DEMO',
    planName: 'Pro Demo',
    description: 'Demo professional plan for growing multi-team organizations.',
    requiresCheckout: true,
    isDemoOnly: true,
    cycles: [
      {
        billingCycle: 'MONTHLY',
        amount: 999,
        currency: 'INR',
        durationDays: 30,
        label: 'Monthly Demo (INR 999)',
      },
      {
        billingCycle: 'YEARLY',
        amount: 9990,
        currency: 'INR',
        durationDays: 365,
        label: 'Yearly Demo (INR 9,990)',
      },
    ],
  },
  ENTERPRISE_DEMO: {
    planCode: 'ENTERPRISE_DEMO',
    planName: 'Enterprise Demo',
    description: 'Demo enterprise plan for large multi-project companies.',
    requiresCheckout: true,
    isDemoOnly: true,
    cycles: [
      {
        billingCycle: 'MONTHLY',
        amount: 2999,
        currency: 'INR',
        durationDays: 30,
        label: 'Monthly Demo (INR 2,999)',
      },
      {
        billingCycle: 'YEARLY',
        amount: 29990,
        currency: 'INR',
        durationDays: 365,
        label: 'Yearly Demo (INR 29,990)',
      },
    ],
  },
};

export function resolvePlanAndCycle(planCodeRaw: unknown, billingCycleRaw?: unknown) {
  const planCode = typeof planCodeRaw === 'string' ? planCodeRaw.trim() : '';
  if (!PLAN_CODES.includes(planCode as PlanCode)) {
    throw new ValidationError(`planCode must be one of: ${PLAN_CODES.join(', ')}`);
  }

  const plan = SERVER_PLAN_CATALOG[planCode as PlanCode];
  const requestedCycle = typeof billingCycleRaw === 'string' ? billingCycleRaw.trim() : '';

  const cycle = requestedCycle
    ? plan.cycles.find((c) => c.billingCycle === requestedCycle)
    : plan.cycles[0];

  if (!cycle) {
    throw new ValidationError(
      `billingCycle for ${plan.planCode} must be one of: ${plan.cycles.map((c) => c.billingCycle).join(', ')}`
    );
  }

  return { plan, cycle };
}
