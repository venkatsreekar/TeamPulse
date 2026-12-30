import { errors } from '@strapi/utils';
import {
  ALLOCATION_UID,
  computeEodStatus,
  computeMorningStatus,
  computeOverallOutcome,
  DAILY_LOG_UID,
  DAILY_PLAN_ITEM_UID,
  DAILY_PLAN_REVISION_UID,
  DAILY_PLAN_UID,
  DAILY_REMINDER_UID,
  evaluateRemindersForCompany,
  getCompanyNow,
  getMondaySundayWeekBounds,
  MANAGER_FOLLOW_UP_UID,
  MEMBERSHIP_UID,
  PROJECT_ISSUE_UID,
  PROJECT_UID,
} from '../../../utils/daily-plan-helpers';
import { assertValidCalendarDate } from '../../../utils/date';
import { intervalsOverlap } from '../../../utils/allocation-capacity';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import { isManagerPortalMembership, sanitizeCompanyMembership } from '../../../utils/tenancy';
import {
  assertOnlyAllowedKeys,
  optionalNullableString,
  requireNonEmptyString,
  unwrapBodyData,
  validateEnum,
} from '../../../utils/validation';
import { sanitizeFollowUp } from '../../manager-follow-up/controllers/manager-follow-up';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const ITEM_OUTCOMES = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED'] as const;

const DAILY_PLAN_POPULATE = {
  company: true,
  resourceMembership: { populate: { user: true } },
  items: {
    populate: {
      project: true,
    },
  },
  revisions: {
    populate: {
      dailyPlanItem: true,
      changedByMembership: { populate: { user: true } },
    },
  },
  followUps: {
    populate: {
      dailyPlanItem: { populate: { project: true } },
      resourceMembership: { populate: { user: true } },
      createdByMembership: { populate: { user: true } },
    },
  },
} as const;

function sanitizePlanItem(item: any) {
  if (!item || typeof item !== 'object') return null;
  return {
    documentId: item.documentId ?? null,
    project: item.project
      ? {
          documentId: item.project.documentId,
          name: item.project.name,
          projectKey: item.project.projectKey,
          status: item.project.status,
        }
      : null,
    projectSnapshotName: item.projectSnapshotName ?? item.project?.name ?? null,
    projectSnapshotKey: item.projectSnapshotKey ?? item.project?.projectKey ?? null,
    plannedWork: String(item.plannedWork ?? ''),
    expectedOutcome: item.expectedOutcome ?? null,
    notes: item.notes ?? null,
    outcome: String(item.outcome ?? 'NOT_STARTED'),
    actualCompletedWork: item.actualCompletedWork ?? null,
    remainingWork: item.remainingWork ?? null,
    blockerDetails: item.blockerDetails ?? null,
    nextSteps: item.nextSteps ?? null,
    sortOrder: Number(item.sortOrder ?? 0),
  };
}

function sanitizePlanRevision(rev: any) {
  if (!rev || typeof rev !== 'object') return null;
  return {
    documentId: rev.documentId ?? null,
    revisionType: String(rev.revisionType ?? 'ITEM_REVISED'),
    dailyPlanItemDocumentId: rev.dailyPlanItem?.documentId ?? null,
    previousPlannedWork: rev.previousPlannedWork ?? null,
    newPlannedWork: rev.newPlannedWork ?? null,
    previousProjectName: rev.previousProjectName ?? null,
    newProjectName: rev.newProjectName ?? null,
    reason: rev.reason ?? null,
    changedBy: rev.changedByMembership ? sanitizeCompanyMembership(rev.changedByMembership) : null,
    changedAt: rev.changedAt ?? null,
  };
}

function sanitizeDailyPlan(plan: any, company: any, includePrivateFollowUps: boolean) {
  if (!plan || typeof plan !== 'object') return null;
  const companyNow = getCompanyNow(company);
  const workingDate = String(plan.workingDate || '');
  const items = Array.isArray(plan.items)
    ? [...plan.items]
        .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0))
        .map(sanitizePlanItem)
        .filter(Boolean)
    : [];
  const revisions = Array.isArray(plan.revisions)
    ? [...plan.revisions]
        .sort((a, b) => String(b.changedAt || '').localeCompare(String(a.changedAt || '')))
        .map(sanitizePlanRevision)
        .filter(Boolean)
    : [];

  return {
    documentId: plan.documentId ?? null,
    workingDate,
    morningSubmittedAt: plan.morningSubmittedAt ?? null,
    eodSubmittedAt: plan.eodSubmittedAt ?? null,
    morningOnTime: plan.morningOnTime ?? null,
    eodOnTime: plan.eodOnTime ?? null,
    morningStatus: computeMorningStatus(plan, workingDate, companyNow),
    eodStatus: computeEodStatus(plan, workingDate, companyNow),
    overallOutcome: computeOverallOutcome(items),
    revisionCount: Number(plan.revisionCount ?? 0),
    amendmentReason: plan.amendmentReason ?? null,
    resourceMembership: plan.resourceMembership
      ? sanitizeCompanyMembership(plan.resourceMembership)
      : null,
    items,
    revisions,
    ...(includePrivateFollowUps
      ? {
          followUps: Array.isArray(plan.followUps)
            ? plan.followUps.map(sanitizeFollowUp).filter(Boolean)
            : [],
        }
      : {}),
  };
}

function sanitizeReminder(r: any) {
  if (!r || typeof r !== 'object') return null;
  return {
    documentId: r.documentId ?? null,
    workingDate: r.workingDate ?? null,
    reminderType: String(r.reminderType ?? ''),
    title: String(r.title ?? ''),
    message: String(r.message ?? ''),
    linkHref: String(r.linkHref ?? '/resource/daily-updates'),
    sentAt: r.sentAt ?? null,
    deliveryStatus: String(r.deliveryStatus ?? 'IN_APP_SENT'),
    readAt: r.readAt ?? null,
    resourceMembership: r.resourceMembership ? sanitizeCompanyMembership(r.resourceMembership) : null,
  };
}

async function resolveValidatedPlanItems(
  strapi: any,
  companyId: number,
  membershipId: number,
  workingDate: string,
  rawItems: unknown
) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new ValidationError('At least one planned work item is required');
  }
  if (rawItems.length > 25) {
    throw new ValidationError('Maximum 25 work items per daily plan');
  }

  const allocations = await strapi.db.query(ALLOCATION_UID).findMany({
    where: {
      company: { id: companyId },
      resourceMembership: { id: membershipId },
      status: { $in: ['ACTIVE', 'PLANNED', 'ON_HOLD'] },
    },
    populate: { project: true },
  });

  const activeAllocProjects = new Map<string, any>();
  for (const alloc of allocations as any[]) {
    if (!alloc.project || alloc.project.status === 'ARCHIVED') continue;
    if (
      alloc.status === 'ACTIVE' ||
      intervalsOverlap(workingDate, workingDate, alloc.plannedStartDate, alloc.plannedEndDate)
    ) {
      activeAllocProjects.set(String(alloc.project.documentId), alloc.project);
    }
  }

  const resolved: Array<{
    itemDocumentId?: string | null;
    project: any | null;
    plannedWork: string;
    expectedOutcome: string | null;
    notes: string | null;
    sortOrder: number;
  }> = [];

  for (let i = 0; i < rawItems.length; i += 1) {
    const raw = rawItems[i] as Record<string, any>;
    if (!raw || typeof raw !== 'object') {
      throw new ValidationError(`Item ${i + 1} must be an object`);
    }
    const plannedWork = requireNonEmptyString(raw.plannedWork, `items[${i}].plannedWork`, {
      minLength: 2,
      maxLength: 3000,
    });
    const expectedOutcome = optionalNullableString(raw.expectedOutcome, `items[${i}].expectedOutcome`, {
      maxLength: 2000,
    });
    const notes = optionalNullableString(raw.notes, `items[${i}].notes`, { maxLength: 2000 });

    const projDocId =
      typeof raw.projectDocumentId === 'string' ? raw.projectDocumentId.trim() : '';
    let project: any = null;
    if (projDocId) {
      project = activeAllocProjects.get(projDocId);
      if (!project) {
        const anyProj = await strapi.db.query(PROJECT_UID).findOne({
          where: { documentId: projDocId, company: { id: companyId } },
        });
        if (!anyProj) {
          throw new NotFoundError('Selected project does not belong to your company');
        }
        throw new ForbiddenError(
          `You do not have an active assignment to project "${anyProj.name}"`
        );
      }
    } else if (activeAllocProjects.size > 0) {
      throw new ValidationError(`Please select an assigned Project for work item ${i + 1}`);
    }

    resolved.push({
      itemDocumentId:
        typeof raw.itemDocumentId === 'string' && raw.itemDocumentId.trim()
          ? raw.itemDocumentId.trim()
          : null,
      project,
      plannedWork,
      expectedOutcome: expectedOutcome ?? null,
      notes: notes ?? null,
      sortOrder: i,
    });
  }

  return resolved;
}

export default {
  async roster(ctx: any) {
    const company = ctx.state.company;
    const companyNow = getCompanyNow(company);
    const workingDate =
      typeof ctx.query?.date === 'string' && ctx.query.date.trim()
        ? assertValidCalendarDate(ctx.query.date.trim())
        : companyNow.todayDate;

    await evaluateRemindersForCompany(strapi, company, workingDate).catch(() => {});

    const [resources, allocations, plans, legacyLogs] = await Promise.all([
      strapi.db.query(MEMBERSHIP_UID).findMany({
        where: {
          company: { id: company.id },
          membershipType: 'RESOURCE',
          status: 'ACTIVE',
        },
        populate: { user: true },
        orderBy: [{ displayName: 'asc' }],
      }),
      strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          status: { $in: ['ACTIVE', 'PLANNED'] },
        },
        populate: { project: true, resourceMembership: true },
      }),
      strapi.db.query(DAILY_PLAN_UID).findMany({
        where: { company: { id: company.id }, workingDate },
        populate: DAILY_PLAN_POPULATE,
      }),
      strapi.db.query(DAILY_LOG_UID).findMany({
        where: { company: { id: company.id }, updateDate: workingDate, status: 'SUBMITTED' },
        populate: { resourceMembership: true, project: true },
      }),
    ]);

    const allocsByMember = new Map<number, any[]>();
    for (const a of allocations as any[]) {
      const mId = Number(a.resourceMembership?.id);
      if (!mId || !a.project || a.project.status === 'ARCHIVED') continue;
      if (!allocsByMember.has(mId)) allocsByMember.set(mId, []);
      allocsByMember.get(mId)!.push(a);
    }

    const planByMember = new Map<number, any>();
    for (const p of plans as any[]) {
      const mId = Number(p.resourceMembership?.id);
      if (mId) planByMember.set(mId, p);
    }

    const legacyByMember = new Map<number, any[]>();
    for (const l of legacyLogs as any[]) {
      const mId = Number(l.resourceMembership?.id);
      if (!mId) continue;
      if (!legacyByMember.has(mId)) legacyByMember.set(mId, []);
      legacyByMember.get(mId)!.push(l);
    }

    const search = typeof ctx.query?.search === 'string' ? ctx.query.search.trim().toLowerCase() : '';
    const projectFilter = typeof ctx.query?.project === 'string' ? ctx.query.project.trim() : '';
    const morningFilter = typeof ctx.query?.morningStatus === 'string' ? ctx.query.morningStatus.trim().toUpperCase() : '';
    const eodFilter = typeof ctx.query?.eodStatus === 'string' ? ctx.query.eodStatus.trim().toUpperCase() : '';
    const outcomeFilter = typeof ctx.query?.outcome === 'string' ? ctx.query.outcome.trim().toUpperCase() : '';
    const sortBy = typeof ctx.query?.sortBy === 'string' ? ctx.query.sortBy.trim() : 'name';

    let morningSubmittedCount = 0;
    let eodSubmittedCount = 0;
    let completedItemsCount = 0;
    let blockedItemsCount = 0;
    let missingSubmissionsCount = 0;

    const allRows = (resources as any[]).map((res) => {
      const mId = Number(res.id);
      const memberAllocs = allocsByMember.get(mId) || [];
      const rawPlan = planByMember.get(mId) || null;
      const sanitizedPlan = rawPlan ? sanitizeDailyPlan(rawPlan, company, true) : null;
      const memberLegacy = legacyByMember.get(mId) || [];

      const uniqueProjects = Array.from(
        new Map(
          memberAllocs.map((a) => [
            a.project.documentId,
            {
              documentId: a.project.documentId,
              name: a.project.name,
              projectKey: a.project.projectKey,
              status: a.project.status,
              responsibility: a.responsibility,
            },
          ])
        ).values()
      );

      const morningStatus = sanitizedPlan?.morningStatus ?? 'PENDING';
      const eodStatus = sanitizedPlan?.eodStatus ?? computeEodStatus(null, workingDate, companyNow);
      const workOutcome = sanitizedPlan ? sanitizedPlan.overallOutcome : 'NOT_STARTED';
      const items = sanitizedPlan?.items ?? [];

      if (morningStatus === 'SUBMITTED' || morningStatus === 'LATE') {
        morningSubmittedCount += 1;
      } else {
        missingSubmissionsCount += 1;
      }
      if (eodStatus === 'SUBMITTED' || eodStatus === 'LATE') {
        eodSubmittedCount += 1;
      }
      for (const it of items as any[]) {
        if (it.outcome === 'COMPLETED') completedItemsCount += 1;
        if (it.outcome === 'BLOCKED') blockedItemsCount += 1;
      }

      const openFollowUpsCount = (sanitizedPlan?.followUps || []).filter(
        (f: any) => f.status !== 'RESOLVED'
      ).length;
      const blockedCount = (items as any[]).filter((it) => it.outcome === 'BLOCKED').length;

      const plannedPreview =
        items.length > 0
          ? items.map((it: any) => it.plannedWork).join(' • ')
          : memberLegacy.length > 0
            ? String(memberLegacy[0].plannedWork || memberLegacy[0].completedWork || '')
            : null;

      return {
        resourceMembership: sanitizeCompanyMembership(res),
        workingDate,
        assignedProjects: uniqueProjects,
        hasNoAssignment: uniqueProjects.length === 0,
        morningStatus,
        morningSubmittedAt: sanitizedPlan?.morningSubmittedAt ?? null,
        morningOnTime: sanitizedPlan?.morningOnTime ?? null,
        eodStatus,
        eodSubmittedAt: sanitizedPlan?.eodSubmittedAt ?? null,
        eodOnTime: sanitizedPlan?.eodOnTime ?? null,
        workOutcome,
        plannedWorkPreview: plannedPreview,
        itemsCount: items.length,
        items,
        revisionCount: sanitizedPlan?.revisionCount ?? 0,
        blockedCount,
        openFollowUpsCount,
        dailyPlanDocumentId: sanitizedPlan?.documentId ?? null,
        legacyUpdatesCount: memberLegacy.length,
      };
    });

    let filtered = allRows.filter((row) => {
      if (search) {
        const nameMatch = (row.resourceMembership?.displayName || '').toLowerCase().includes(search);
        const emailMatch = (row.resourceMembership?.user?.email || '').toLowerCase().includes(search);
        const planMatch = (row.plannedWorkPreview || '').toLowerCase().includes(search);
        if (!nameMatch && !emailMatch && !planMatch) return false;
      }
      if (projectFilter) {
        const inAlloc = row.assignedProjects.some((p: any) => p.documentId === projectFilter);
        const inPlan = row.items.some((it: any) => it.project?.documentId === projectFilter);
        if (!inAlloc && !inPlan) return false;
      }
      if (morningFilter && row.morningStatus !== morningFilter) return false;
      if (eodFilter && row.eodStatus !== eodFilter) return false;
      if (outcomeFilter && row.workOutcome !== outcomeFilter) return false;
      return true;
    });

    if (sortBy === 'missing') {
      filtered = [...filtered].sort((a, b) => {
        const aMiss = a.morningStatus === 'PENDING' ? 0 : a.eodStatus === 'OVERDUE' || a.eodStatus === 'AWAITING' ? 1 : 2;
        const bMiss = b.morningStatus === 'PENDING' ? 0 : b.eodStatus === 'OVERDUE' || b.eodStatus === 'AWAITING' ? 1 : 2;
        return aMiss - bMiss || (a.resourceMembership?.displayName || '').localeCompare(b.resourceMembership?.displayName || '');
      });
    } else if (sortBy === 'blocked') {
      filtered = [...filtered].sort((a, b) => {
        return b.blockedCount - a.blockedCount || (a.resourceMembership?.displayName || '').localeCompare(b.resourceMembership?.displayName || '');
      });
    } else {
      filtered = [...filtered].sort((a, b) =>
        (a.resourceMembership?.displayName || '').localeCompare(b.resourceMembership?.displayName || '')
      );
    }

    ctx.body = {
      data: filtered,
      meta: {
        workingDate,
        companyNow,
        overview: {
          totalResources: allRows.length,
          morningSubmittedCount,
          eodSubmittedCount,
          completedItemsCount,
          blockedItemsCount,
          missingSubmissionsCount,
        },
      },
    };
  },

  async myDay(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const companyNow = getCompanyNow(company);
    const workingDate =
      typeof ctx.query?.date === 'string' && ctx.query.date.trim()
        ? assertValidCalendarDate(ctx.query.date.trim())
        : companyNow.todayDate;

    await evaluateRemindersForCompany(strapi, company, companyNow.todayDate).catch(() => {});

    const [plan, allocations, legacyLogs, reminders] = await Promise.all([
      strapi.db.query(DAILY_PLAN_UID).findOne({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          workingDate,
        },
        populate: DAILY_PLAN_POPULATE,
      }),
      strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          status: { $in: ['ACTIVE', 'PLANNED'] },
        },
        populate: { project: true },
      }),
      strapi.db.query(DAILY_LOG_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          updateDate: workingDate,
        },
        populate: { project: true },
      }),
      strapi.db.query(DAILY_REMINDER_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          deliveryStatus: 'IN_APP_SENT',
        },
        orderBy: [{ workingDate: 'desc' }, { sentAt: 'desc' }],
      }),
    ]);

    const assignedProjects = Array.from(
      new Map(
        (allocations as any[])
          .filter((a) => a.project && a.project.status !== 'ARCHIVED')
          .map((a) => [
            a.project.documentId,
            {
              documentId: a.project.documentId,
              name: a.project.name,
              projectKey: a.project.projectKey,
              status: a.project.status,
              responsibility: a.responsibility,
            },
          ])
      ).values()
    );

    ctx.body = {
      data: {
        workingDate,
        companyNow,
        plan: plan ? sanitizeDailyPlan(plan, company, false) : null,
        assignedProjects,
        legacyLogs: (legacyLogs as any[]).map((l) => ({
          documentId: l.documentId,
          updateDate: l.updateDate,
          completedWork: l.completedWork,
          plannedWork: l.plannedWork,
          status: l.status,
          project: l.project ? { documentId: l.project.documentId, name: l.project.name, projectKey: l.project.projectKey } : null,
        })),
        reminders: (reminders as any[]).map(sanitizeReminder),
      },
    };
  },

  async submitMorning(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    if (actorMembership.membershipType !== 'RESOURCE') {
      throw new ForbiddenError('Only active Resource accounts can submit a Morning Plan');
    }

    const companyNow = getCompanyNow(company);
    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(body, ['workingDate', 'items'], 'Invalid fields in morning plan payload');

    const workingDate = body.workingDate
      ? assertValidCalendarDate(String(body.workingDate).trim())
      : companyNow.todayDate;

    if (workingDate > companyNow.todayDate) {
      throw new ValidationError('Cannot submit a Morning Plan for a future date');
    }

    const uniqueKey = `${company.id}:${actorMembership.id}:${workingDate}`;
    const existing = await strapi.db.query(DAILY_PLAN_UID).findOne({
      where: { uniqueKey },
    });
    if (existing) {
      throwConflict(
        ctx,
        `A Morning Plan already exists for ${workingDate}. Please use Revise Plan instead.`
      );
    }

    const resolvedItems = await resolveValidatedPlanItems(
      strapi,
      company.id,
      actorMembership.id,
      workingDate,
      body.items
    );

    const nowIso = new Date().toISOString();
    const isOnTime =
      workingDate === companyNow.todayDate &&
      companyNow.minutesSinceMidnight <= companyNow.morningDeadlineMinutes;

    let plan: any;
    try {
      plan = await strapi.documents(DAILY_PLAN_UID).create({
        data: {
          company: company.id,
          resourceMembership: actorMembership.id,
          workingDate,
          uniqueKey,
          morningSubmittedAt: nowIso,
          morningOnTime: isOnTime,
          revisionCount: 0,
        },
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, `A Morning Plan already exists for ${workingDate}`);
      }
      throw err;
    }

    for (const item of resolvedItems) {
      const createdItem = await strapi.documents(DAILY_PLAN_ITEM_UID).create({
        data: {
          company: company.id,
          dailyPlan: plan.id,
          project: item.project ? item.project.id : null,
          projectSnapshotName: item.project ? item.project.name : 'Unassigned / General',
          projectSnapshotKey: item.project ? item.project.projectKey : null,
          plannedWork: item.plannedWork,
          expectedOutcome: item.expectedOutcome,
          notes: item.notes,
          outcome: 'NOT_STARTED',
          sortOrder: item.sortOrder,
        },
      });

      await strapi.documents(DAILY_PLAN_REVISION_UID).create({
        data: {
          company: company.id,
          dailyPlan: plan.id,
          dailyPlanItem: createdItem.id,
          revisionType: 'PLAN_CREATED',
          previousPlannedWork: null,
          newPlannedWork: item.plannedWork,
          previousProjectName: null,
          newProjectName: item.project ? item.project.name : null,
          reason: 'Initial Morning Plan submission',
          changedByMembership: actorMembership.id,
          changedAt: nowIso,
        },
      });
    }

    const morningKey = `${company.id}:${actorMembership.id}:${workingDate}:MORNING_PLAN`;
    const pendingRem = await strapi.db.query(DAILY_REMINDER_UID).findOne({
      where: { uniqueKey: morningKey },
    });
    if (pendingRem && pendingRem.deliveryStatus === 'IN_APP_SENT') {
      await strapi.documents(DAILY_REMINDER_UID).update({
        documentId: pendingRem.documentId,
        data: { deliveryStatus: 'COMPLETED' },
      });
    }

    const fullPlan = await strapi.db.query(DAILY_PLAN_UID).findOne({
      where: { documentId: plan.documentId },
      populate: DAILY_PLAN_POPULATE,
    });

    ctx.status = 201;
    ctx.body = { data: sanitizeDailyPlan(fullPlan, company, false) };
  },

  async revisePlan(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params?.documentId || '').trim();

    const plan = await strapi.db.query(DAILY_PLAN_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: DAILY_PLAN_POPULATE,
    });
    if (!plan) {
      throw new NotFoundError('Daily plan not found');
    }
    if (plan.resourceMembership?.id !== actorMembership.id) {
      throw new ForbiddenError('You can only revise your own Daily Plan');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(body, ['items', 'reason'], 'Invalid fields in plan revision payload');

    const reason = optionalNullableString(body.reason, 'reason', { maxLength: 1000 });
    if (plan.eodSubmittedAt && !reason) {
      throw new ValidationError(
        'A revision reason is required when amending a plan after End-of-Day report submission'
      );
    }

    const resolvedItems = await resolveValidatedPlanItems(
      strapi,
      company.id,
      actorMembership.id,
      String(plan.workingDate),
      body.items
    );

    const existingItems = Array.isArray(plan.items) ? plan.items : [];
    const existingByDocId = new Map<string, any>(
      existingItems.map((it: any) => [String(it.documentId), it])
    );
    const incomingDocIds = new Set<string>();
    const nowIso = new Date().toISOString();
    let changesCount = 0;

    for (const item of resolvedItems) {
      const existingItem = item.itemDocumentId ? existingByDocId.get(item.itemDocumentId) : null;
      if (existingItem) {
        incomingDocIds.add(existingItem.documentId);
        const prevProj = existingItem.projectSnapshotName || existingItem.project?.name || null;
        const nextProj = item.project ? item.project.name : null;
        const changed =
          existingItem.plannedWork !== item.plannedWork ||
          prevProj !== nextProj ||
          (existingItem.expectedOutcome ?? null) !== item.expectedOutcome;

        await strapi.documents(DAILY_PLAN_ITEM_UID).update({
          documentId: existingItem.documentId,
          data: {
            project: item.project ? item.project.id : null,
            projectSnapshotName: nextProj || 'Unassigned / General',
            projectSnapshotKey: item.project ? item.project.projectKey : null,
            plannedWork: item.plannedWork,
            expectedOutcome: item.expectedOutcome,
            notes: item.notes,
            sortOrder: item.sortOrder,
          },
        });

        if (changed) {
          changesCount += 1;
          await strapi.documents(DAILY_PLAN_REVISION_UID).create({
            data: {
              company: company.id,
              dailyPlan: plan.id,
              dailyPlanItem: existingItem.id,
              revisionType: plan.eodSubmittedAt ? 'EOD_AMENDED' : 'ITEM_REVISED',
              previousPlannedWork: existingItem.plannedWork,
              newPlannedWork: item.plannedWork,
              previousProjectName: prevProj,
              newProjectName: nextProj,
              reason: reason ?? null,
              changedByMembership: actorMembership.id,
              changedAt: nowIso,
            },
          });
        }
      } else {
        changesCount += 1;
        const createdItem = await strapi.documents(DAILY_PLAN_ITEM_UID).create({
          data: {
            company: company.id,
            dailyPlan: plan.id,
            project: item.project ? item.project.id : null,
            projectSnapshotName: item.project ? item.project.name : 'Unassigned / General',
            projectSnapshotKey: item.project ? item.project.projectKey : null,
            plannedWork: item.plannedWork,
            expectedOutcome: item.expectedOutcome,
            notes: item.notes,
            outcome: 'NOT_STARTED',
            sortOrder: item.sortOrder,
          },
        });
        await strapi.documents(DAILY_PLAN_REVISION_UID).create({
          data: {
            company: company.id,
            dailyPlan: plan.id,
            dailyPlanItem: createdItem.id,
            revisionType: 'ITEM_ADDED',
            previousPlannedWork: null,
            newPlannedWork: item.plannedWork,
            previousProjectName: null,
            newProjectName: item.project ? item.project.name : null,
            reason: reason ?? null,
            changedByMembership: actorMembership.id,
            changedAt: nowIso,
          },
        });
      }
    }

    for (const oldItem of existingItems) {
      if (!incomingDocIds.has(oldItem.documentId)) {
        if (plan.eodSubmittedAt) {
          throw new ValidationError(
            'Cannot delete work items after End-of-Day report has been submitted'
          );
        }
        changesCount += 1;
        await strapi.documents(DAILY_PLAN_REVISION_UID).create({
          data: {
            company: company.id,
            dailyPlan: plan.id,
            dailyPlanItem: null,
            revisionType: 'ITEM_REMOVED',
            previousPlannedWork: oldItem.plannedWork,
            newPlannedWork: null,
            previousProjectName: oldItem.projectSnapshotName || oldItem.project?.name || null,
            newProjectName: null,
            reason: reason ?? null,
            changedByMembership: actorMembership.id,
            changedAt: nowIso,
          },
        });
        await strapi.documents(DAILY_PLAN_ITEM_UID).delete({
          documentId: oldItem.documentId,
        });
      }
    }

    await strapi.documents(DAILY_PLAN_UID).update({
      documentId: plan.documentId,
      data: {
        revisionCount: Number(plan.revisionCount ?? 0) + (changesCount > 0 ? 1 : 0),
        ...(plan.eodSubmittedAt && reason ? { amendmentReason: reason } : {}),
      },
    });

    const updated = await strapi.db.query(DAILY_PLAN_UID).findOne({
      where: { documentId: plan.documentId },
      populate: DAILY_PLAN_POPULATE,
    });

    ctx.body = { data: sanitizeDailyPlan(updated, company, false) };
  },

  async submitEod(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params?.documentId || '').trim();

    const plan = await strapi.db.query(DAILY_PLAN_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: DAILY_PLAN_POPULATE,
    });
    if (!plan) {
      throw new NotFoundError('Daily plan not found');
    }
    if (plan.resourceMembership?.id !== actorMembership.id) {
      throw new ForbiddenError('You can only submit End-of-Day reports for your own Daily Plan');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['items', 'amendmentReason'],
      'Invalid fields in End-of-Day report payload'
    );

    if (!Array.isArray(body.items) || body.items.length === 0) {
      throw new ValidationError('Outcomes for your planned work items are required');
    }

    const amendmentReason = optionalNullableString(body.amendmentReason, 'amendmentReason', {
      maxLength: 1000,
    });
    if (plan.eodSubmittedAt && !amendmentReason) {
      throw new ValidationError(
        'Please provide an amendment reason when updating a submitted End-of-Day report'
      );
    }

    const itemsByDocId = new Map<string, any>(
      (plan.items || []).map((it: any) => [String(it.documentId), it])
    );
    const nowIso = new Date().toISOString();

    for (let i = 0; i < body.items.length; i += 1) {
      const entry = body.items[i] as Record<string, any>;
      const itemDocId = requireNonEmptyString(entry?.itemDocumentId, `items[${i}].itemDocumentId`);
      const targetItem = itemsByDocId.get(itemDocId);
      if (!targetItem) {
        throw new NotFoundError(`Work item "${itemDocId}" not found in this Daily Plan`);
      }

      const outcome = validateEnum(
        String(entry.outcome || '').trim().toUpperCase(),
        ITEM_OUTCOMES,
        `items[${i}].outcome`
      );
      const actualCompletedWork = requireNonEmptyString(
        entry.actualCompletedWork,
        `items[${i}].actualCompletedWork`,
        { minLength: 2, maxLength: 3000 }
      );
      const remainingWork = optionalNullableString(entry.remainingWork, `items[${i}].remainingWork`, {
        maxLength: 2000,
      });
      const blockerDetails = optionalNullableString(
        entry.blockerDetails,
        `items[${i}].blockerDetails`,
        { maxLength: 2000 }
      );
      const nextSteps = optionalNullableString(entry.nextSteps, `items[${i}].nextSteps`, {
        maxLength: 2000,
      });

      if (outcome === 'BLOCKED' && !blockerDetails) {
        throw new ValidationError(
          `Blocker details are required when item "${targetItem.plannedWork.slice(0, 40)}" is marked BLOCKED`
        );
      }

      await strapi.documents(DAILY_PLAN_ITEM_UID).update({
        documentId: targetItem.documentId,
        data: {
          outcome,
          actualCompletedWork,
          remainingWork: remainingWork ?? null,
          blockerDetails: blockerDetails ?? null,
          nextSteps: nextSteps ?? null,
        },
      });
    }

    if (plan.eodSubmittedAt && amendmentReason) {
      await strapi.documents(DAILY_PLAN_REVISION_UID).create({
        data: {
          company: company.id,
          dailyPlan: plan.id,
          dailyPlanItem: null,
          revisionType: 'EOD_AMENDED',
          previousPlannedWork: null,
          newPlannedWork: null,
          reason: amendmentReason,
          changedByMembership: actorMembership.id,
          changedAt: nowIso,
        },
      });
    }

    const companyNow = getCompanyNow(company);
    const workingDate = String(plan.workingDate);
    const eodOnTime =
      plan.eodSubmittedAt
        ? plan.eodOnTime
        : workingDate === companyNow.todayDate &&
          companyNow.minutesSinceMidnight <= companyNow.eodDeadlineMinutes;

    await strapi.documents(DAILY_PLAN_UID).update({
      documentId: plan.documentId,
      data: {
        eodSubmittedAt: plan.eodSubmittedAt || nowIso,
        eodOnTime,
        ...(amendmentReason ? { amendmentReason } : {}),
      },
    });

    const eodKey = `${company.id}:${actorMembership.id}:${workingDate}:EOD_REPORT`;
    const pendingRem = await strapi.db.query(DAILY_REMINDER_UID).findOne({
      where: { uniqueKey: eodKey },
    });
    if (pendingRem && pendingRem.deliveryStatus === 'IN_APP_SENT') {
      await strapi.documents(DAILY_REMINDER_UID).update({
        documentId: pendingRem.documentId,
        data: { deliveryStatus: 'COMPLETED' },
      });
    }

    const updated = await strapi.db.query(DAILY_PLAN_UID).findOne({
      where: { documentId: plan.documentId },
      populate: DAILY_PLAN_POPULATE,
    });

    ctx.body = { data: sanitizeDailyPlan(updated, company, false) };
  },

  async resourceDetail(ctx: any) {
    const company = ctx.state.company;
    const companyNow = getCompanyNow(company);
    const membershipDocId = String(ctx.params?.membershipDocumentId || '').trim();
    const workingDate =
      typeof ctx.query?.date === 'string' && ctx.query.date.trim()
        ? assertValidCalendarDate(ctx.query.date.trim())
        : companyNow.todayDate;

    const resource = await strapi.db.query(MEMBERSHIP_UID).findOne({
      where: { documentId: membershipDocId, company: { id: company.id } },
      populate: { user: true },
    });
    if (!resource) {
      throw new NotFoundError('Resource not found in your company');
    }

    const [allocations, projectIssues, plan, previousPlans, legacyLogs] = await Promise.all([
      strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: resource.id },
          status: { $in: ['ACTIVE', 'PLANNED'] },
        },
        populate: { project: true },
      }),
      strapi.db.query(PROJECT_ISSUE_UID).findMany({
        where: {
          company: { id: company.id },
          reportedByMembership: { id: resource.id },
        },
        populate: { project: true },
        orderBy: [{ createdAt: 'desc' }],
        limit: 10,
      }),
      strapi.db.query(DAILY_PLAN_UID).findOne({
        where: {
          company: { id: company.id },
          resourceMembership: { id: resource.id },
          workingDate,
        },
        populate: DAILY_PLAN_POPULATE,
      }),
      strapi.db.query(DAILY_PLAN_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: resource.id },
          workingDate: { $lt: workingDate },
        },
        populate: DAILY_PLAN_POPULATE,
        orderBy: [{ workingDate: 'desc' }],
        limit: 1,
      }),
      strapi.db.query(DAILY_LOG_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: resource.id },
          updateDate: workingDate,
          status: 'SUBMITTED',
        },
        populate: { project: true },
      }),
    ]);

    ctx.body = {
      data: {
        workingDate,
        companyNow,
        resource: sanitizeCompanyMembership(resource),
        allocations: (allocations as any[]).map((a) => ({
          documentId: a.documentId,
          responsibility: a.responsibility,
          status: a.status,
          plannedStartDate: a.plannedStartDate,
          plannedEndDate: a.plannedEndDate,
          project: a.project
            ? {
                documentId: a.project.documentId,
                name: a.project.name,
                projectKey: a.project.projectKey,
                status: a.project.status,
              }
            : null,
        })),
        projectIssues: (projectIssues as any[]).map((iss) => ({
          documentId: iss.documentId,
          title: iss.title,
          severity: iss.severity,
          status: iss.status,
          createdAt: iss.createdAt ?? null,
          project: iss.project
            ? { documentId: iss.project.documentId, name: iss.project.name, projectKey: iss.project.projectKey }
            : null,
        })),
        dailyPlan: plan ? sanitizeDailyPlan(plan, company, true) : null,
        previousDailyPlan: previousPlans[0]
          ? sanitizeDailyPlan(previousPlans[0], company, true)
          : null,
        legacyLogs: (legacyLogs as any[]).map((l) => ({
          documentId: l.documentId,
          updateDate: l.updateDate,
          completedWork: l.completedWork,
          plannedWork: l.plannedWork,
          additionalNotes: l.additionalNotes ?? null,
          status: l.status,
          submittedAt: l.submittedAt ?? null,
          project: l.project
            ? { documentId: l.project.documentId, name: l.project.name, projectKey: l.project.projectKey }
            : null,
        })),
      },
    };
  },

  async history(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const isManager = isManagerPortalMembership(actorMembership.membershipType);

    let targetMembershipId: number | null = isManager ? null : actorMembership.id;
    if (isManager && typeof ctx.query?.resource === 'string' && ctx.query.resource.trim()) {
      const mem = await strapi.db.query(MEMBERSHIP_UID).findOne({
        where: { documentId: ctx.query.resource.trim(), company: { id: company.id } },
      });
      if (!mem) {
        ctx.body = { data: [] };
        return;
      }
      targetMembershipId = mem.id;
    }

    const dateFrom =
      typeof ctx.query?.dateFrom === 'string' && ctx.query.dateFrom.trim()
        ? assertValidCalendarDate(ctx.query.dateFrom.trim())
        : null;
    const dateTo =
      typeof ctx.query?.dateTo === 'string' && ctx.query.dateTo.trim()
        ? assertValidCalendarDate(ctx.query.dateTo.trim())
        : null;

    const planWhere: Record<string, any> = { company: { id: company.id } };
    const logWhere: Record<string, any> = { company: { id: company.id } };
    if (isManager) {
      logWhere.status = 'SUBMITTED';
    }
    if (targetMembershipId) {
      planWhere.resourceMembership = { id: targetMembershipId };
      logWhere.resourceMembership = { id: targetMembershipId };
    }
    if (dateFrom || dateTo) {
      planWhere.workingDate = {
        ...(dateFrom ? { $gte: dateFrom } : {}),
        ...(dateTo ? { $lte: dateTo } : {}),
      };
      logWhere.updateDate = {
        ...(dateFrom ? { $gte: dateFrom } : {}),
        ...(dateTo ? { $lte: dateTo } : {}),
      };
    }

    const [plans, legacyLogs] = await Promise.all([
      strapi.db.query(DAILY_PLAN_UID).findMany({
        where: planWhere,
        populate: DAILY_PLAN_POPULATE,
        orderBy: [{ workingDate: 'desc' }],
        limit: 100,
      }),
      strapi.db.query(DAILY_LOG_UID).findMany({
        where: logWhere,
        populate: { resourceMembership: { populate: { user: true } }, project: true },
        orderBy: [{ updateDate: 'desc' }],
        limit: 100,
      }),
    ]);

    const projectFilter = typeof ctx.query?.project === 'string' ? ctx.query.project.trim() : '';
    const stageFilter = typeof ctx.query?.stage === 'string' ? ctx.query.stage.trim().toUpperCase() : '';
    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim().toUpperCase() : '';

    const entries: any[] = [];
    for (const p of plans as any[]) {
      const sanitized = sanitizeDailyPlan(p, company, isManager);
      if (!sanitized) continue;

      if (projectFilter) {
        const matchesProj = sanitized.items.some(
          (it: any) => it.project?.documentId === projectFilter
        );
        if (!matchesProj) continue;
      }
      if (stageFilter === 'MORNING' && statusFilter && sanitized.morningStatus !== statusFilter) {
        continue;
      }
      if (stageFilter === 'EOD' && statusFilter && sanitized.eodStatus !== statusFilter) {
        continue;
      }

      entries.push({ kind: 'DAILY_PLAN', ...sanitized });
    }

    for (const l of legacyLogs as any[]) {
      if (projectFilter && l.project?.documentId !== projectFilter) continue;
      if (stageFilter === 'MORNING' || stageFilter === 'EOD') continue;
      entries.push({
        kind: 'LEGACY_LOG',
        documentId: l.documentId,
        workingDate: l.updateDate,
        resourceMembership: l.resourceMembership
          ? sanitizeCompanyMembership(l.resourceMembership)
          : null,
        legacyProject: l.project
          ? { documentId: l.project.documentId, name: l.project.name, projectKey: l.project.projectKey }
          : null,
        completedWork: l.completedWork,
        plannedWork: l.plannedWork,
        additionalNotes: l.additionalNotes ?? null,
        legacyStatus: l.status,
        submittedAt: l.submittedAt ?? null,
      });
    }

    entries.sort((a, b) => String(b.workingDate).localeCompare(String(a.workingDate)));
    ctx.body = { data: entries };
  },

  async weeklySummary(ctx: any) {
    const company = ctx.state.company;
    const companyNow = getCompanyNow(company);
    const rawWeekStart =
      typeof ctx.query?.weekStart === 'string' && ctx.query.weekStart.trim()
        ? ctx.query.weekStart.trim()
        : undefined;

    const { weekStart, weekEnd, dates } = getMondaySundayWeekBounds(
      rawWeekStart,
      companyNow.todayDate
    );

    const [resources, allocations, plans, followUps] = await Promise.all([
      strapi.db.query(MEMBERSHIP_UID).findMany({
        where: {
          company: { id: company.id },
          membershipType: 'RESOURCE',
          status: 'ACTIVE',
        },
        populate: { user: true },
        orderBy: [{ displayName: 'asc' }],
      }),
      strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          status: { $in: ['ACTIVE', 'PLANNED'] },
        },
        populate: { project: true, resourceMembership: true },
      }),
      strapi.db.query(DAILY_PLAN_UID).findMany({
        where: {
          company: { id: company.id },
          workingDate: { $gte: weekStart, $lte: weekEnd },
        },
        populate: DAILY_PLAN_POPULATE,
      }),
      strapi.db.query(MANAGER_FOLLOW_UP_UID).findMany({
        where: {
          company: { id: company.id },
          status: { $in: ['OPEN', 'IN_PROGRESS'] },
        },
        populate: { resourceMembership: true, dailyPlanItem: true },
      }),
    ]);

    const elapsedDates = dates.filter((d) => d <= companyNow.todayDate);
    const workingDaysElapsed = Math.max(0, elapsedDates.length);

    let morningPlansSubmitted = 0;
    let eodReportsSubmitted = 0;
    let onTimeSubmissions = 0;
    let lateSubmissions = 0;
    let completedItems = 0;
    let inProgressItems = 0;
    let blockedItems = 0;
    let notStartedItems = 0;

    const plansByMember = new Map<number, any[]>();
    const seenPlanIds = new Set<string>();
    const seenItemIds = new Set<string>();
    const projectMap = new Map<string, any>();
    const blockers: any[] = [];

    const openFollowUpsByMember = new Map<number, number>();
    const followUpByItemDocId = new Set<string>();
    for (const f of followUps as any[]) {
      const mId = Number(f.resourceMembership?.id);
      if (mId) openFollowUpsByMember.set(mId, (openFollowUpsByMember.get(mId) || 0) + 1);
      if (f.dailyPlanItem?.documentId) followUpByItemDocId.add(String(f.dailyPlanItem.documentId));
    }

    for (const p of plans as any[]) {
      if (seenPlanIds.has(String(p.documentId))) continue;
      seenPlanIds.add(String(p.documentId));
      const mId = Number(p.resourceMembership?.id);
      if (mId) {
        if (!plansByMember.has(mId)) plansByMember.set(mId, []);
        plansByMember.get(mId)!.push(p);
      }

      if (p.morningSubmittedAt) {
        morningPlansSubmitted += 1;
        if (p.morningOnTime === false) lateSubmissions += 1;
        else onTimeSubmissions += 1;
      }
      if (p.eodSubmittedAt) {
        eodReportsSubmitted += 1;
        if (p.eodOnTime === false) lateSubmissions += 1;
        else onTimeSubmissions += 1;
      }

      for (const it of (p.items || []) as any[]) {
        if (seenItemIds.has(String(it.documentId))) continue;
        seenItemIds.add(String(it.documentId));

        const outcome = String(it.outcome || 'NOT_STARTED');
        if (outcome === 'COMPLETED') completedItems += 1;
        else if (outcome === 'IN_PROGRESS') inProgressItems += 1;
        else if (outcome === 'BLOCKED') blockedItems += 1;
        else notStartedItems += 1;

        const projDocId = it.project?.documentId || 'UNASSIGNED';
        const projName = it.projectSnapshotName || it.project?.name || 'Unassigned';
        const projKey = it.projectSnapshotKey || it.project?.projectKey || '—';
        if (!projectMap.has(projDocId)) {
          projectMap.set(projDocId, {
            documentId: it.project?.documentId || null,
            name: projName,
            projectKey: projKey,
            participantIds: new Set<number>(),
            plannedItems: 0,
            completedItems: 0,
            inProgressItems: 0,
            blockedItems: 0,
          });
        }
        const pEntry = projectMap.get(projDocId);
        if (mId) pEntry.participantIds.add(mId);
        pEntry.plannedItems += 1;
        if (outcome === 'COMPLETED') pEntry.completedItems += 1;
        else if (outcome === 'IN_PROGRESS') pEntry.inProgressItems += 1;
        else if (outcome === 'BLOCKED') pEntry.blockedItems += 1;

        if (outcome === 'BLOCKED' || it.blockerDetails) {
          blockers.push({
            itemDocumentId: it.documentId,
            dailyPlanDocumentId: p.documentId,
            workingDate: p.workingDate,
            blockerDetails: it.blockerDetails || 'Blocked',
            plannedWork: it.plannedWork,
            resource: p.resourceMembership ? sanitizeCompanyMembership(p.resourceMembership) : null,
            projectName: projName,
            projectKey: projKey,
            hasFollowUp: followUpByItemDocId.has(String(it.documentId)),
          });
        }
      }
    }

    const allocsByMember = new Map<number, any[]>();
    for (const a of allocations as any[]) {
      const mId = Number(a.resourceMembership?.id);
      if (mId && a.project) {
        if (!allocsByMember.has(mId)) allocsByMember.set(mId, []);
        allocsByMember.get(mId)!.push(a.project);
      }
    }

    const resourceSummaries = (resources as any[]).map((res) => {
      const mId = Number(res.id);
      const mPlans = plansByMember.get(mId) || [];
      const mProjs = Array.from(
        new Map(
          (allocsByMember.get(mId) || []).map((pr: any) => [
            pr.documentId,
            { documentId: pr.documentId, name: pr.name, projectKey: pr.projectKey },
          ])
        ).values()
      );
      let planned = 0;
      let completed = 0;
      let incomplete = 0;
      let blocked = 0;
      for (const mp of mPlans) {
        for (const it of mp.items || []) {
          planned += 1;
          if (it.outcome === 'COMPLETED') completed += 1;
          else if (it.outcome === 'BLOCKED') blocked += 1;
          else incomplete += 1;
        }
      }
      const submittedDates = new Set(mPlans.filter((mp) => mp.morningSubmittedAt).map((mp) => mp.workingDate));
      const missingDays = elapsedDates.filter((d) => !submittedDates.has(d)).length;

      return {
        resourceMembership: sanitizeCompanyMembership(res),
        assignedProjects: mProjs,
        plannedItems: planned,
        completedItems: completed,
        incompleteItems: incomplete,
        blockedItems: blocked,
        missingDailySubmissions: missingDays,
        openFollowUps: openFollowUpsByMember.get(mId) || 0,
        plans: mPlans.map((mp) => ({
          documentId: mp.documentId,
          workingDate: mp.workingDate,
          morningSubmittedAt: mp.morningSubmittedAt,
          eodSubmittedAt: mp.eodSubmittedAt,
        })),
      };
    });

    const expectedTotalSubmissions = resources.length * workingDaysElapsed;
    const missingSubmissions = Math.max(0, expectedTotalSubmissions - morningPlansSubmitted);

    ctx.body = {
      data: {
        weekStart,
        weekEnd,
        timeZone: companyNow.timeZone,
        submissionOverview: {
          totalActiveResources: resources.length,
          workingDaysElapsed,
          morningPlansSubmitted,
          eodReportsSubmitted,
          missingSubmissions,
          onTimeSubmissions,
          lateSubmissions,
        },
        outcomeOverview: {
          completedItems,
          inProgressItems,
          blockedItems,
          notStartedItems,
        },
        resourceSummaries,
        projectSummaries: Array.from(projectMap.values()).map((p) => ({
          documentId: p.documentId,
          name: p.name,
          projectKey: p.projectKey,
          participatingResourcesCount: p.participantIds.size,
          plannedItems: p.plannedItems,
          completedItems: p.completedItems,
          inProgressItems: p.inProgressItems,
          blockedItems: p.blockedItems,
        })),
        blockers,
      },
    };
  },

  async reminders(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const companyNow = getCompanyNow(company);
    const isManager = isManagerPortalMembership(actorMembership.membershipType);

    await evaluateRemindersForCompany(strapi, company, companyNow.todayDate).catch(() => {});

    const where: Record<string, any> = {
      company: { id: company.id },
      deliveryStatus: 'IN_APP_SENT',
    };
    if (!isManager) {
      where.resourceMembership = { id: actorMembership.id };
    }

    const rows = await strapi.db.query(DAILY_REMINDER_UID).findMany({
      where,
      populate: { resourceMembership: { populate: { user: true } } },
      orderBy: [{ workingDate: 'desc' }, { sentAt: 'desc' }],
      limit: 50,
    });

    ctx.body = {
      data: (rows as any[]).map(sanitizeReminder),
      meta: { todayDate: companyNow.todayDate, timeZone: companyNow.timeZone },
    };
  },

  async dismissReminder(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params?.documentId || '').trim();

    const existing = await strapi.db.query(DAILY_REMINDER_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { resourceMembership: true },
    });
    if (!existing) {
      throw new NotFoundError('Reminder not found');
    }
    if (
      !isManagerPortalMembership(actorMembership.membershipType) &&
      existing.resourceMembership?.id !== actorMembership.id
    ) {
      throw new ForbiddenError('You can only dismiss your own reminders');
    }

    const updated = await strapi.documents(DAILY_REMINDER_UID).update({
      documentId,
      data: {
        deliveryStatus: 'DISMISSED',
        readAt: new Date().toISOString(),
      },
    });

    ctx.body = { data: sanitizeReminder(updated) };
  },
};
