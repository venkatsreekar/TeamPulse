import { errors } from '@strapi/utils';
import {
  DAILY_PLAN_ITEM_UID,
  DAILY_PLAN_UID,
  MANAGER_FOLLOW_UP_UID,
  MEMBERSHIP_UID,
} from '../../../utils/daily-plan-helpers';
import { isManagerPortalMembership, sanitizeCompanyMembership } from '../../../utils/tenancy';
import {
  assertOnlyAllowedKeys,
  optionalNullableString,
  requireNonEmptyString,
  unwrapBodyData,
  validateEnum,
} from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const FOLLOW_UP_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const;

const FOLLOW_UP_POPULATE = {
  dailyPlan: true,
  dailyPlanItem: { populate: { project: true } },
  resourceMembership: { populate: { user: true } },
  createdByMembership: { populate: { user: true } },
} as const;

export function sanitizeFollowUp(item: any) {
  if (!item || typeof item !== 'object') return null;
  return {
    documentId: item.documentId ?? null,
    title: String(item.title ?? ''),
    internalNote: String(item.internalNote ?? ''),
    status: String(item.status ?? 'OPEN'),
    history: Array.isArray(item.history) ? item.history : [],
    dailyPlanDocumentId: item.dailyPlan?.documentId ?? null,
    dailyPlanWorkingDate: item.dailyPlan?.workingDate ?? null,
    dailyPlanItem: item.dailyPlanItem
      ? {
          documentId: item.dailyPlanItem.documentId,
          plannedWork: item.dailyPlanItem.plannedWork,
          projectName:
            item.dailyPlanItem.projectSnapshotName || item.dailyPlanItem.project?.name || null,
        }
      : null,
    resourceMembership: item.resourceMembership
      ? sanitizeCompanyMembership(item.resourceMembership)
      : null,
    createdByMembership: item.createdByMembership
      ? sanitizeCompanyMembership(item.createdByMembership)
      : null,
    createdAt: item.createdAt ?? null,
    updatedAt: item.updatedAt ?? null,
  };
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      throw new ForbiddenError('Private Manager follow-up notes are restricted to Managers');
    }

    const where: Record<string, any> = { company: { id: company.id } };

    const dailyPlanDocId =
      typeof ctx.query?.dailyPlan === 'string' ? ctx.query.dailyPlan.trim() : '';
    if (dailyPlanDocId) {
      const plan = await strapi.db.query(DAILY_PLAN_UID).findOne({
        where: { documentId: dailyPlanDocId, company: { id: company.id } },
      });
      if (!plan) return { data: [] };
      where.dailyPlan = { id: plan.id };
    }

    const resourceDocId =
      typeof ctx.query?.resource === 'string' ? ctx.query.resource.trim() : '';
    if (resourceDocId) {
      const resMem = await strapi.db.query(MEMBERSHIP_UID).findOne({
        where: { documentId: resourceDocId, company: { id: company.id } },
      });
      if (!resMem) return { data: [] };
      where.resourceMembership = { id: resMem.id };
    }

    const statusFilter =
      typeof ctx.query?.status === 'string' ? ctx.query.status.trim().toUpperCase() : '';
    if (statusFilter) {
      validateEnum(statusFilter, FOLLOW_UP_STATUSES, 'status');
      where.status = statusFilter;
    }

    const rows = await strapi.db.query(MANAGER_FOLLOW_UP_UID).findMany({
      where,
      populate: FOLLOW_UP_POPULATE,
      orderBy: [{ updatedAt: 'desc' }],
      limit: 100,
    });

    ctx.body = {
      data: rows.map(sanitizeFollowUp).filter(Boolean),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      throw new ForbiddenError('Only Managers can create follow-up notes');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['dailyPlanDocumentId', 'dailyPlanItemDocumentId', 'resourceMembershipDocumentId', 'title', 'internalNote', 'status'],
      'Invalid fields for manager follow-up'
    );

    const title = requireNonEmptyString(body.title, 'title', { minLength: 2, maxLength: 200 });
    const internalNote = requireNonEmptyString(body.internalNote, 'internalNote', {
      minLength: 2,
      maxLength: 5000,
    });
    const status = body.status
      ? validateEnum(String(body.status).trim().toUpperCase(), FOLLOW_UP_STATUSES, 'status')
      : 'OPEN';

    const dailyPlanDocId = requireNonEmptyString(body.dailyPlanDocumentId, 'dailyPlanDocumentId');
    const plan = await strapi.db.query(DAILY_PLAN_UID).findOne({
      where: { documentId: dailyPlanDocId, company: { id: company.id } },
      populate: { resourceMembership: true },
    });
    if (!plan) {
      throw new NotFoundError('Daily plan not found in your company');
    }

    let planItem: any = null;
    if (typeof body.dailyPlanItemDocumentId === 'string' && body.dailyPlanItemDocumentId.trim()) {
      planItem = await strapi.db.query(DAILY_PLAN_ITEM_UID).findOne({
        where: {
          documentId: body.dailyPlanItemDocumentId.trim(),
          company: { id: company.id },
          dailyPlan: { id: plan.id },
        },
      });
      if (!planItem) {
        throw new NotFoundError('Daily plan work item not found');
      }
    }

    const resourceId = plan.resourceMembership?.id;
    if (!resourceId) {
      throw new ValidationError('Daily plan is missing resource membership');
    }

    const nowIso = new Date().toISOString();
    const initialHistory = [
      {
        action: 'CREATED',
        status,
        note: internalNote,
        actorName: actorMembership.displayName || 'Manager',
        actorDocumentId: actorMembership.documentId,
        at: nowIso,
      },
    ];

    const created = await strapi.documents(MANAGER_FOLLOW_UP_UID).create({
      data: {
        company: company.id,
        dailyPlan: plan.id,
        dailyPlanItem: planItem ? planItem.id : null,
        resourceMembership: resourceId,
        createdByMembership: actorMembership.id,
        title,
        internalNote,
        status,
        history: initialHistory,
      },
      populate: FOLLOW_UP_POPULATE,
    });

    ctx.status = 201;
    ctx.body = { data: sanitizeFollowUp(created) };
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      throw new ForbiddenError('Only Managers can update follow-up notes');
    }

    const documentId = String(ctx.params?.documentId || '').trim();
    const existing = await strapi.db.query(MANAGER_FOLLOW_UP_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: FOLLOW_UP_POPULATE,
    });
    if (!existing) {
      throw new NotFoundError('Follow-up note not found');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['title', 'internalNote', 'status', 'comment'],
      'Invalid fields for follow-up update'
    );

    const nextTitle =
      body.title !== undefined
        ? requireNonEmptyString(body.title, 'title', { minLength: 2, maxLength: 200 })
        : existing.title;
    const nextNote =
      body.internalNote !== undefined
        ? requireNonEmptyString(body.internalNote, 'internalNote', { minLength: 2, maxLength: 5000 })
        : existing.internalNote;
    const nextStatus =
      body.status !== undefined
        ? validateEnum(String(body.status).trim().toUpperCase(), FOLLOW_UP_STATUSES, 'status')
        : existing.status;
    const comment = optionalNullableString(body.comment, 'comment', { maxLength: 2000 });

    const prevHistory = Array.isArray(existing.history) ? existing.history : [];
    const nextHistory = [
      ...prevHistory,
      {
        action: nextStatus !== existing.status ? 'STATUS_CHANGED' : 'COMMENT_ADDED',
        previousStatus: existing.status,
        status: nextStatus,
        note: comment || nextNote,
        actorName: actorMembership.displayName || 'Manager',
        actorDocumentId: actorMembership.documentId,
        at: new Date().toISOString(),
      },
    ];

    const updated = await strapi.documents(MANAGER_FOLLOW_UP_UID).update({
      documentId,
      data: {
        title: nextTitle,
        internalNote: nextNote,
        status: nextStatus,
        history: nextHistory,
      },
      populate: FOLLOW_UP_POPULATE,
    });

    ctx.body = { data: sanitizeFollowUp(updated) };
  },
};
