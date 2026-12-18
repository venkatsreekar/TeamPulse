import crypto from 'crypto';
import { DEMO_PAYMENT_NOTICE, type BillingCycle, type PlanCode } from './plans';

export type SimulatedOutcome = 'SUCCESS' | 'FAIL';

export interface PaymentChargeRequest {
  companyId: number;
  subscriptionDocumentId: string;
  planCode: PlanCode;
  billingCycle: BillingCycle;
  amount: number;
  currency: string;
  idempotencyKey: string;
  simulateOutcome: SimulatedOutcome;
}

export interface PaymentChargeResult {
  transactionRef: string;
  status: 'SUCCEEDED' | 'FAILED';
  attemptedAt: string;
  completedAt: string;
  metadata: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly providerName: string;
  processPayment(req: PaymentChargeRequest): Promise<PaymentChargeResult>;
}

export class MockDemoPaymentProvider implements PaymentProvider {
  readonly providerName = 'MOCK_DEMO_PROVIDER';

  async processPayment(req: PaymentChargeRequest): Promise<PaymentChargeResult> {
    const now = new Date().toISOString();
    const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
    const transactionRef = `DEMO-TXN-${Date.now()}-${suffix}`;
    const succeeded = req.simulateOutcome === 'SUCCESS';

    return {
      transactionRef,
      status: succeeded ? 'SUCCEEDED' : 'FAILED',
      attemptedAt: now,
      completedAt: now,
      metadata: {
        provider: this.providerName,
        planCode: req.planCode,
        billingCycle: req.billingCycle,
        simulatedOutcome: req.simulateOutcome,
        notice: DEMO_PAYMENT_NOTICE,
      },
    };
  }
}

export const defaultPaymentProvider: PaymentProvider = new MockDemoPaymentProvider();
