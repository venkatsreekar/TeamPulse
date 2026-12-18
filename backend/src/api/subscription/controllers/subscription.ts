import { DEMO_PAYMENT_NOTICE, SERVER_PLAN_CATALOG } from '../../../utils/plans';
import { sanitizeCompany } from '../../../utils/tenancy';

const SUBSCRIPTION_UID = 'api::subscription.subscription';
const TXN_UID = 'api::demo-payment-transaction.demo-payment-transaction';

export default {
  async plans(ctx: any) {
    ctx.body = {
      data: Object.values(SERVER_PLAN_CATALOG),
      notice: DEMO_PAYMENT_NOTICE,
    };
  },

  async current(ctx: any) {
    const company = ctx.state.company;

    const [subscription, transactions] = await Promise.all([
      strapi.db.query(SUBSCRIPTION_UID).findOne({
        where: { company: { id: company.id } },
      }),
      strapi.db.query(TXN_UID).findMany({
        where: { company: { id: company.id } },
        orderBy: { attemptedAt: 'desc' },
        limit: 50,
      }),
    ]);

    ctx.body = {
      notice: DEMO_PAYMENT_NOTICE,
      data: {
        company: sanitizeCompany(company),
        subscription: subscription
          ? {
              documentId: subscription.documentId,
              planCode: subscription.planCode,
              planName: subscription.planName,
              billingCycle: subscription.billingCycle,
              status: subscription.status,
              startDate: subscription.startDate ?? null,
              expiryDate: subscription.expiryDate ?? null,
              createdAt: subscription.createdAt ?? null,
              updatedAt: subscription.updatedAt ?? null,
            }
          : null,
        transactions: (transactions as any[]).map((txn) => ({
          documentId: txn.documentId,
          transactionRef: txn.transactionRef,
          idempotencyKey: txn.idempotencyKey ?? null,
          status: txn.status,
          amount: Number(txn.amount ?? 0),
          currency: txn.currency ?? 'INR',
          provider: txn.provider ?? 'MOCK_DEMO_PROVIDER',
          attemptedAt: txn.attemptedAt ?? null,
          completedAt: txn.completedAt ?? null,
          metadata: txn.metadata ?? null,
        })),
      },
    };
  },
};
