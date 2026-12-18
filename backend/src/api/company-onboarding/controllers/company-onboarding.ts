import crypto from 'crypto';
import { errors } from '@strapi/utils';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import { defaultPaymentProvider, type SimulatedOutcome } from '../../../utils/payment-provider';
import { DEMO_PAYMENT_NOTICE, resolvePlanAndCycle } from '../../../utils/plans';
import {
  hashInviteToken,
  type InvitableRole,
  normalizeCompanySlug,
  sanitizeCompany,
  sanitizeCompanyMembership,
  sanitizeV2SessionUser,
} from '../../../utils/tenancy';
import {
  assertOnlyAllowedKeys,
  optionalNullableString,
  requireNonEmptyString,
  unwrapBodyData,
} from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const USER_UID = 'plugin::users-permissions.user';
const ROLE_UID = 'plugin::users-permissions.role';
const COMPANY_UID = 'api::company.company';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const INVITATION_UID = 'api::company-invitation.company-invitation';
const SUBSCRIPTION_UID = 'api::subscription.subscription';
const TXN_UID = 'api::demo-payment-transaction.demo-payment-transaction';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeSubscriptionRecord(sub: any) {
  if (!sub || typeof sub !== 'object') return null;
  return {
    documentId: sub.documentId ?? null,
    planCode: sub.planCode,
    planName: sub.planName,
    billingCycle: sub.billingCycle,
    status: sub.status,
    startDate: sub.startDate ?? null,
    expiryDate: sub.expiryDate ?? null,
    createdAt: sub.createdAt ?? null,
    updatedAt: sub.updatedAt ?? null,
  };
}

function sanitizeTransactionRecord(txn: any) {
  if (!txn || typeof txn !== 'object') return null;
  return {
    documentId: txn.documentId ?? null,
    transactionRef: txn.transactionRef,
    idempotencyKey: txn.idempotencyKey ?? null,
    status: txn.status,
    amount: Number(txn.amount ?? 0),
    currency: txn.currency ?? 'INR',
    provider: txn.provider ?? 'MOCK_DEMO_PROVIDER',
    attemptedAt: txn.attemptedAt ?? null,
    completedAt: txn.completedAt ?? null,
    metadata: txn.metadata ?? null,
  };
}

async function acceptInvitedSignup(ctx: any, expectedRole: InvitableRole) {
  const body = unwrapBodyData(ctx);
  assertOnlyAllowedKeys(
    body,
    ['token', 'displayName', 'email', 'password', 'designation', 'department'],
    'Invalid fields for invitation signup'
  );

  const rawToken = requireNonEmptyString(body.token, 'token', { minLength: 10, maxLength: 256 });
  const displayName = requireNonEmptyString(body.displayName, 'displayName', {
    minLength: 2,
    maxLength: 100,
  });
  const email = requireNonEmptyString(body.email, 'email', { maxLength: 150 }).toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new ValidationError('Please provide a valid email address');
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 6) {
    throw new ValidationError('password must be at least 6 characters');
  }

  const tokenHash = hashInviteToken(rawToken);
  const invitation = await strapi.db.query(INVITATION_UID).findOne({
    where: { tokenHash },
    populate: ['company'],
  });

  if (!invitation) {
    throw new NotFoundError('Invalid or unknown invitation token');
  }

  if (invitation.status !== 'PENDING') {
    throw new ValidationError(`This invitation has already been ${String(invitation.status).toLowerCase()}`);
  }

  if (new Date(invitation.expiresAt).getTime() <= Date.now()) {
    await strapi.documents(INVITATION_UID).update({
      documentId: invitation.documentId,
      data: { status: 'EXPIRED' },
    });
    throw new ValidationError('This invitation has expired');
  }

  if (!invitation.company || invitation.company.status !== 'ACTIVE') {
    throw new ForbiddenError('The inviting company workspace is inactive');
  }

  if (invitation.invitedRole !== expectedRole) {
    throw new ForbiddenError(`This invitation is for a ${invitation.invitedRole} account, not ${expectedRole}`);
  }

  if (String(invitation.email).toLowerCase() !== email) {
    throw new ForbiddenError('Email address does not match the invitation');
  }

  const existingUser = await strapi.db.query(USER_UID).findOne({
    where: { email },
  });
  if (existingUser) {
    throwConflict(ctx, `An account with email ${email} already exists`);
  }

  const roleName = expectedRole === 'MANAGER' ? 'Manager' : 'Resource';
  const roleRecord = await strapi.db.query(ROLE_UID).findOne({
    where: { name: roleName },
  });
  if (!roleRecord) {
    throw new Error(`Application role "${roleName}" is not configured`);
  }

  const designation =
    optionalNullableString(body.designation, 'designation', { maxLength: 100 }) ??
    invitation.designation ??
    (expectedRole === 'MANAGER' ? 'Project Manager' : 'Team Resource');
  const department =
    optionalNullableString(body.department, 'department', { maxLength: 100 }) ??
    invitation.department ??
    'Engineering';

  let createdUser: any = null;
  let createdMembership: any = null;

  try {
    createdUser = await strapi.plugin('users-permissions').service('user').add({
      username: email,
      email,
      password,
      confirmed: true,
      blocked: false,
      provider: 'local',
      role: roleRecord.id,
    });

    createdMembership = await strapi.documents(MEMBERSHIP_UID).create({
      data: {
        user: createdUser.id,
        company: invitation.company.id,
        membershipType: expectedRole,
        status: 'ACTIVE',
        displayName,
        designation,
        department,
        primaryOwnerCompanyKey: null,
      },
      populate: {
        company: true,
        user: true,
      },
    });

    await strapi.documents(INVITATION_UID).update({
      documentId: invitation.documentId,
      data: {
        status: 'ACCEPTED',
        acceptedAt: new Date().toISOString(),
        acceptedBy: createdUser.id,
      },
    });

    const fullUser = await strapi.db.query(USER_UID).findOne({
      where: { id: createdUser.id },
      populate: ['role'],
    });

    ctx.status = 201;
    ctx.body = {
      user: sanitizeV2SessionUser(fullUser, createdMembership),
      company: sanitizeCompany(invitation.company),
      membership: sanitizeCompanyMembership(createdMembership),
    };
  } catch (err) {
    if (createdMembership?.documentId) {
      await strapi.documents(MEMBERSHIP_UID).delete({ documentId: createdMembership.documentId }).catch(() => {});
    }
    if (createdUser?.id) {
      await strapi.plugin('users-permissions').service('user').remove({ id: createdUser.id }).catch(() => {});
    }
    if (isUniqueConstraintError(err)) {
      throwConflict(ctx, 'Account or membership already exists');
    }
    throw err;
  }
}

export default {
  async managerSignup(ctx: any) {
    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['companyName', 'companySlug', 'displayName', 'email', 'password', 'designation', 'department'],
      'Invalid fields for manager company signup'
    );

    const companyName = requireNonEmptyString(body.companyName, 'companyName', {
      minLength: 2,
      maxLength: 120,
    });
    const rawSlug =
      typeof body.companySlug === 'string' && body.companySlug.trim().length > 0
        ? body.companySlug
        : companyName;
    const companySlug = normalizeCompanySlug(rawSlug);
    if (companySlug.length < 2) {
      throw new ValidationError('companySlug must contain at least 2 alphanumeric characters');
    }

    const displayName = requireNonEmptyString(body.displayName, 'displayName', {
      minLength: 2,
      maxLength: 100,
    });
    const email = requireNonEmptyString(body.email, 'email', { maxLength: 150 }).toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      throw new ValidationError('Please provide a valid email address');
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 6) {
      throw new ValidationError('password must be at least 6 characters');
    }

    const designation =
      optionalNullableString(body.designation, 'designation', { maxLength: 100 }) ?? 'Primary Owner';
    const department =
      optionalNullableString(body.department, 'department', { maxLength: 100 }) ?? 'Leadership';

    const [existingUser, existingCompany] = await Promise.all([
      strapi.db.query(USER_UID).findOne({ where: { email } }),
      strapi.db.query(COMPANY_UID).findOne({ where: { slug: companySlug } }),
    ]);

    if (existingUser) {
      throwConflict(ctx, `An account with email ${email} already exists`);
    }
    if (existingCompany) {
      throwConflict(ctx, `A company with slug "${companySlug}" already exists`);
    }

    const ownerRole = await strapi.db.query(ROLE_UID).findOne({
      where: { name: 'Primary Owner' },
    });
    if (!ownerRole) {
      throw new Error('Application role "Primary Owner" is not configured');
    }

    let createdCompany: any = null;
    let createdUser: any = null;
    let createdMembership: any = null;

    try {
      createdCompany = await strapi.documents(COMPANY_UID).create({
        data: {
          name: companyName,
          slug: companySlug,
          status: 'PENDING_ACTIVATION',
        },
      });

      createdUser = await strapi.plugin('users-permissions').service('user').add({
        username: email,
        email,
        password,
        confirmed: true,
        blocked: false,
        provider: 'local',
        role: ownerRole.id,
      });

      createdMembership = await strapi.documents(MEMBERSHIP_UID).create({
        data: {
          user: createdUser.id,
          company: createdCompany.id,
          membershipType: 'PRIMARY_OWNER',
          status: 'ACTIVE',
          displayName,
          designation,
          department,
          primaryOwnerCompanyKey: String(createdCompany.id),
        },
        populate: {
          company: true,
          user: true,
        },
      });

      const fullUser = await strapi.db.query(USER_UID).findOne({
        where: { id: createdUser.id },
        populate: ['role'],
      });

      ctx.status = 201;
      ctx.body = {
        user: sanitizeV2SessionUser(fullUser, createdMembership),
        company: sanitizeCompany(createdCompany),
        membership: sanitizeCompanyMembership(createdMembership),
      };
    } catch (err) {
      if (createdMembership?.documentId) {
        await strapi.documents(MEMBERSHIP_UID).delete({ documentId: createdMembership.documentId }).catch(() => {});
      }
      if (createdUser?.id) {
        await strapi.plugin('users-permissions').service('user').remove({ id: createdUser.id }).catch(() => {});
      }
      if (createdCompany?.documentId) {
        await strapi.documents(COMPANY_UID).delete({ documentId: createdCompany.documentId }).catch(() => {});
      }
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'Company slug or user email is already registered');
      }
      throw err;
    }
  },

  async resourceSignup(ctx: any) {
    return acceptInvitedSignup(ctx, 'RESOURCE');
  },

  async managerInviteSignup(ctx: any) {
    return acceptInvitedSignup(ctx, 'MANAGER');
  },

  async selectPlan(ctx: any) {
    const company = ctx.state.company;
    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(body, ['planCode', 'billingCycle'], 'Invalid fields for plan selection');

    const { plan, cycle } = resolvePlanAndCycle(body.planCode, body.billingCycle);
    const existingSub = await strapi.db.query(SUBSCRIPTION_UID).findOne({
      where: { company: { id: company.id } },
    });

    const now = new Date();
    const expiry = new Date(now.getTime() + cycle.durationDays * 24 * 60 * 60 * 1000);

    let subscription: any;
    let updatedCompany = company;

    if (!plan.requiresCheckout) {
      // FREE_TRIAL activates immediately with 14-day trial period
      if (existingSub) {
        subscription = await strapi.documents(SUBSCRIPTION_UID).update({
          documentId: existingSub.documentId,
          data: {
            planCode: plan.planCode,
            planName: plan.planName,
            billingCycle: cycle.billingCycle,
            status: 'ACTIVE',
            startDate: now.toISOString(),
            expiryDate: expiry.toISOString(),
          },
        });
      } else {
        subscription = await strapi.documents(SUBSCRIPTION_UID).create({
          data: {
            company: company.id,
            planCode: plan.planCode,
            planName: plan.planName,
            billingCycle: cycle.billingCycle,
            status: 'ACTIVE',
            startDate: now.toISOString(),
            expiryDate: expiry.toISOString(),
          },
        });
      }

      if (company.status !== 'ACTIVE') {
        updatedCompany = await strapi.documents(COMPANY_UID).update({
          documentId: company.documentId,
          data: { status: 'ACTIVE' },
        });
      }
    } else {
      // Paid demo plans require mock checkout before activating
      if (existingSub) {
        subscription = await strapi.documents(SUBSCRIPTION_UID).update({
          documentId: existingSub.documentId,
          data: {
            planCode: plan.planCode,
            planName: plan.planName,
            billingCycle: cycle.billingCycle,
            status: existingSub.status === 'ACTIVE' && company.status === 'ACTIVE' ? 'ACTIVE' : 'PENDING_PAYMENT',
          },
        });
      } else {
        subscription = await strapi.documents(SUBSCRIPTION_UID).create({
          data: {
            company: company.id,
            planCode: plan.planCode,
            planName: plan.planName,
            billingCycle: cycle.billingCycle,
            status: 'PENDING_PAYMENT',
          },
        });
      }
    }

    ctx.body = {
      data: {
        requiresCheckout: plan.requiresCheckout,
        notice: DEMO_PAYMENT_NOTICE,
        company: sanitizeCompany(updatedCompany),
        subscription: sanitizeSubscriptionRecord(subscription),
      },
    };
  },

  async checkout(ctx: any) {
    const company = ctx.state.company;
    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['planCode', 'billingCycle', 'simulateOutcome', 'idempotencyKey'],
      'Invalid fields for demo checkout'
    );

    const { plan, cycle } = resolvePlanAndCycle(body.planCode, body.billingCycle);
    const rawOutcome = typeof body.simulateOutcome === 'string' ? body.simulateOutcome.trim().toUpperCase() : 'SUCCESS';
    if (rawOutcome !== 'SUCCESS' && rawOutcome !== 'FAIL') {
      throw new ValidationError('simulateOutcome must be SUCCESS or FAIL');
    }
    const simulateOutcome = rawOutcome as SimulatedOutcome;

    const idempotencyKey =
      typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim().length > 0
        ? body.idempotencyKey.trim().slice(0, 120)
        : `auto-${company.id}-${crypto.randomUUID()}`;

    // Idempotency guard: prevent duplicate activation/processing from repeated requests
    const existingTxn = await strapi.db.query(TXN_UID).findOne({
      where: { idempotencyKey },
      populate: ['company', 'subscription'],
    });
    if (existingTxn) {
      if (Number(existingTxn.company?.id) !== Number(company.id)) {
        throw new ForbiddenError('Idempotency key belongs to another company');
      }
      const existingPlanCode = existingTxn.metadata?.planCode;
      const existingCycle = existingTxn.metadata?.billingCycle;
      if (
        (existingPlanCode && existingPlanCode !== plan.planCode) ||
        (existingCycle && existingCycle !== cycle.billingCycle) ||
        Number(existingTxn.amount) !== Number(cycle.amount)
      ) {
        throwConflict(
          ctx,
          'Idempotency key was already used for a different plan or billing cycle'
        );
      }
      ctx.status = existingTxn.status === 'SUCCEEDED' ? 200 : 402;
      ctx.body = {
        duplicate: true,
        notice: DEMO_PAYMENT_NOTICE,
        data: {
          company: sanitizeCompany(existingTxn.company),
          subscription: sanitizeSubscriptionRecord(existingTxn.subscription),
          transaction: sanitizeTransactionRecord(existingTxn),
        },
        ...(existingTxn.status === 'FAILED'
          ? { error: 'Simulated payment failed — No real money was charged.' }
          : {}),
      };
      return;
    }

    let subscription = await strapi.db.query(SUBSCRIPTION_UID).findOne({
      where: { company: { id: company.id } },
    });

    if (!subscription) {
      subscription = await strapi.documents(SUBSCRIPTION_UID).create({
        data: {
          company: company.id,
          planCode: plan.planCode,
          planName: plan.planName,
          billingCycle: cycle.billingCycle,
          status: 'PENDING_PAYMENT',
        },
      });
    } else if (
      subscription.status === 'ACTIVE' &&
      company.status === 'ACTIVE' &&
      subscription.planCode === plan.planCode &&
      subscription.billingCycle === cycle.billingCycle
    ) {
      throwConflict(ctx, 'This plan and billing cycle is already active for your company');
    }

    const chargeResult = await defaultPaymentProvider.processPayment({
      companyId: Number(company.id),
      subscriptionDocumentId: subscription.documentId,
      planCode: plan.planCode,
      billingCycle: cycle.billingCycle,
      amount: cycle.amount,
      currency: cycle.currency,
      idempotencyKey,
      simulateOutcome,
    });

    const createdTxn = await strapi.documents(TXN_UID).create({
      data: {
        company: company.id,
        subscription: subscription.id,
        transactionRef: chargeResult.transactionRef,
        idempotencyKey,
        status: chargeResult.status,
        amount: cycle.amount,
        currency: cycle.currency,
        provider: defaultPaymentProvider.providerName,
        attemptedAt: chargeResult.attemptedAt,
        completedAt: chargeResult.completedAt,
        metadata: chargeResult.metadata as any,
      },
    });

    let updatedSub = subscription;
    let updatedCompany = company;

    if (chargeResult.status === 'SUCCEEDED') {
      const now = new Date();
      const expiry = new Date(now.getTime() + cycle.durationDays * 24 * 60 * 60 * 1000);
      updatedSub = await strapi.documents(SUBSCRIPTION_UID).update({
        documentId: subscription.documentId,
        data: {
          planCode: plan.planCode,
          planName: plan.planName,
          billingCycle: cycle.billingCycle,
          status: 'ACTIVE',
          startDate: now.toISOString(),
          expiryDate: expiry.toISOString(),
        },
      });

      if (company.status !== 'ACTIVE') {
        updatedCompany = await strapi.documents(COMPANY_UID).update({
          documentId: company.documentId,
          data: { status: 'ACTIVE' },
        });
      }

      ctx.status = 200;
      ctx.body = {
        notice: DEMO_PAYMENT_NOTICE,
        data: {
          company: sanitizeCompany(updatedCompany),
          subscription: sanitizeSubscriptionRecord(updatedSub),
          transaction: sanitizeTransactionRecord(createdTxn),
        },
      };
      return;
    }

    // Payment failed: do NOT activate subscription or company
    ctx.status = 402;
    ctx.body = {
      error: 'Simulated payment failed — No real money was charged.',
      notice: DEMO_PAYMENT_NOTICE,
      data: {
        company: sanitizeCompany(updatedCompany),
        subscription: sanitizeSubscriptionRecord(updatedSub),
        transaction: sanitizeTransactionRecord(createdTxn),
      },
    };
  },
};
