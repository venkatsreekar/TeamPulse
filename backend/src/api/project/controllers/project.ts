import { errors } from '@strapi/utils';
import { addCalendarDays } from '../../../utils/dashboard-helpers';
import { getAsiaKolkataDateString } from '../../../utils/date';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import {
  assertCanManageProject,
  isManagerPortalMembership,
  sanitizeCompany,
  sanitizeCompanyMembership,
} from '../../../utils/tenancy';
import {
  assertOnlyAllowedKeys,
  optionalNullableString,
  parsePagination,
  requireNonEmptyString,
  unwrapBodyData,
  validateEnum,
  validateOptionalDate,
} from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const PROJECT_UID = 'api::project.project';
const TEAM_UID = 'api::team.team';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const ALLOCATION_UID = 'api::project-allocation.project-allocation';

const PROJECT_STATUSES = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'] as const;
const PROJECT_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const PROJECT_KEY_REGEX = /^[A-Za-z0-9_-]{2,20}$/;

function normalizeProjectKey(raw: unknown): string {
  const key = requireNonEmptyString(raw, 'projectKey', { minLength: 2, maxLength: 20 }).toUpperCase();
  if (!PROJECT_KEY_REGEX.test(key)) {
    throw new ValidationError('projectKey must be 2-20 alphanumeric, underscore, or hyphen characters');
  }
  return key;
}

function sanitizeProject(project: any) {
  if (!project || typeof project !== 'object') return null;
  return {
    documentId: project.documentId ?? null,
    name: String(project.name ?? ''),
    projectKey: String(project.projectKey ?? ''),
    description: project.description ?? null,
    status: String(project.status ?? 'PLANNING'),
    priority: String(project.priority ?? 'MEDIUM'),
    plannedStartDate: project.plannedStartDate ?? null,
    targetEndDate: project.targetEndDate ?? null,
    actualStartDate: project.actualStartDate ?? null,
    actualEndDate: project.actualEndDate ?? null,
    company: project.company ? sanitizeCompany(project.company) : null,
    teams: Array.isArray(project.teams)
      ? project.teams.map((t: any) => ({
          documentId: t.documentId ?? null,
          name: String(t.name ?? ''),
          status: String(t.status ?? 'ACTIVE'),
        }))
      : [],
    managers: Array.isArray(project.managers)
      ? project.managers.map(sanitizeCompanyMembership)
      : [],
    createdBy: project.createdByMembership ? sanitizeCompanyMembership(project.createdByMembership) : null,
    createdAt: project.createdAt ?? null,
    updatedAt: project.updatedAt ?? null,
  };
}

async function resolveCompanyTeams(companyId: number, rawDocIds: unknown): Promise<number[]> {
  if (rawDocIds === undefined) return [];
  if (!Array.isArray(rawDocIds)) {
    throw new ValidationError('teamDocumentIds must be an array of team documentIds');
  }
  const uniqueDocIds = Array.from(
    new Set(rawDocIds.map((id) => String(id ?? '').trim()).filter(Boolean))
  );
  if (uniqueDocIds.length === 0) return [];

  const rows = await strapi.db.query(TEAM_UID).findMany({
    where: {
      documentId: { $in: uniqueDocIds },
      company: { id: companyId },
    },
  });

  if (rows.length !== uniqueDocIds.length) {
    throw new NotFoundError('One or more teams do not belong to your company');
  }

  for (const row of rows as any[]) {
    if (row.status === 'ARCHIVED') {
      throw new ValidationError(`Archived team "${row.name}" cannot be associated with a project`);
    }
  }

  return rows.map((r: any) => Number(r.id));
}

async function resolveCompanyManagers(companyId: number, rawDocIds: unknown): Promise<number[]> {
  if (rawDocIds === undefined) return [];
  if (!Array.isArray(rawDocIds)) {
    throw new ValidationError('managerDocumentIds must be an array of membership documentIds');
  }
  const uniqueDocIds = Array.from(
    new Set(rawDocIds.map((id) => String(id ?? '').trim()).filter(Boolean))
  );
  if (uniqueDocIds.length === 0) return [];

  const rows = await strapi.db.query(MEMBERSHIP_UID).findMany({
    where: {
      documentId: { $in: uniqueDocIds },
      company: { id: companyId },
    },
    populate: ['user'],
  });

  if (rows.length !== uniqueDocIds.length) {
    throw new NotFoundError('One or more managers do not belong to your company');
  }

  for (const row of rows as any[]) {
    if (row.status !== 'ACTIVE' || row.user?.blocked) {
      throw new ValidationError(`Manager "${row.displayName}" is inactive`);
    }
    if (row.membershipType !== 'PRIMARY_OWNER' && row.membershipType !== 'MANAGER') {
      throw new ValidationError(
        `Member "${row.displayName}" (${row.membershipType}) cannot be assigned as a Project Manager`
      );
    }
  }

  return rows.map((r: any) => Number(r.id));
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const { page, pageSize } = parsePagination(ctx.query);

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';
    const priorityFilter = typeof ctx.query?.priority === 'string' ? ctx.query.priority.trim() : '';
    const search = typeof ctx.query?.q === 'string' ? ctx.query.q.trim().toLowerCase() : '';

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (statusFilter) {
      where.status = validateEnum(statusFilter, PROJECT_STATUSES, 'status');
    }
    if (priorityFilter) {
      where.priority = validateEnum(priorityFilter, PROJECT_PRIORITIES, 'priority');
    }

    const rows = await strapi.db.query(PROJECT_UID).findMany({
      where,
      populate: {
        company: true,
        teams: true,
        managers: { populate: ['user'] },
        createdByMembership: { populate: ['user'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    const filtered = (rows as any[])
      .map(sanitizeProject)
      .filter((p: any): p is NonNullable<typeof p> => Boolean(p))
      .filter((p: any) => {
        if (!search) return true;
        return (
          p.name.toLowerCase().includes(search) ||
          p.projectKey.toLowerCase().includes(search) ||
          String(p.description ?? '').toLowerCase().includes(search)
        );
      });

    const total = filtered.length;
    const start = (page - 1) * pageSize;

    ctx.body = {
      data: filtered.slice(start, start + pageSize),
      meta: {
        pagination: {
          page,
          pageSize,
          pageCount: Math.max(1, Math.ceil(total / pageSize)),
          total,
        },
      },
    };
  },

  async findOne(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const project = await strapi.db.query(PROJECT_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: {
        company: true,
        teams: true,
        managers: { populate: ['user'] },
        createdByMembership: { populate: ['user'] },
      },
    });

    if (!project) {
      throw new NotFoundError('Project not found');
    }

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      if (project.status === 'ARCHIVED') {
        throw new ForbiddenError('This project is archived and not accessible');
      }
      const activeAlloc = await strapi.db.query(ALLOCATION_UID).findOne({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          project: { id: project.id },
          status: 'ACTIVE',
        },
      });
      if (!activeAlloc) {
        throw new ForbiddenError('You do not have an active allocation to this project');
      }
    }

    ctx.body = {
      data: sanitizeProject(project),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const body = unwrapBodyData(ctx);

    assertOnlyAllowedKeys(
      body,
      [
        'name',
        'projectKey',
        'description',
        'status',
        'priority',
        'plannedStartDate',
        'targetEndDate',
        'actualStartDate',
        'actualEndDate',
        'teamDocumentIds',
        'managerDocumentIds',
      ],
      'Invalid fields for project creation'
    );

    const name = requireNonEmptyString(body.name, 'name', { minLength: 2, maxLength: 150 });
    const projectKey = normalizeProjectKey(body.projectKey);
    const projectKeyUnique = `${company.id}:${projectKey}`;

    const existing = await strapi.db.query(PROJECT_UID).findOne({
      where: { projectKeyUnique },
    });
    if (existing) {
      throwConflict(ctx, `Project key "${projectKey}" already exists in your company`);
    }

    const description =
      optionalNullableString(body.description, 'description', { maxLength: 4000 }) ?? null;
    const status =
      body.status !== undefined ? validateEnum(body.status, PROJECT_STATUSES, 'status') : 'PLANNING';
    const priority =
      body.priority !== undefined
        ? validateEnum(body.priority, PROJECT_PRIORITIES, 'priority')
        : 'MEDIUM';

    const plannedStartDate = validateOptionalDate(body.plannedStartDate, 'plannedStartDate') ?? null;
    const targetEndDate = validateOptionalDate(body.targetEndDate, 'targetEndDate') ?? null;
    const actualStartDate = validateOptionalDate(body.actualStartDate, 'actualStartDate') ?? null;
    const actualEndDate = validateOptionalDate(body.actualEndDate, 'actualEndDate') ?? null;

    if (plannedStartDate && targetEndDate && plannedStartDate > targetEndDate) {
      throw new ValidationError('targetEndDate must be on or after plannedStartDate');
    }

    const teamIds = await resolveCompanyTeams(Number(company.id), body.teamDocumentIds);
    const managerIds =
      actorMembership.membershipType === 'MANAGER'
        ? [Number(actorMembership.id)]
        : body.managerDocumentIds !== undefined
          ? await resolveCompanyManagers(Number(company.id), body.managerDocumentIds)
          : [Number(actorMembership.id)];

    try {
      const created = await strapi.documents(PROJECT_UID).create({
        data: {
          name,
          projectKey,
          projectKeyUnique,
          description,
          status,
          priority,
          plannedStartDate,
          targetEndDate,
          actualStartDate,
          actualEndDate,
          company: company.id,
          teams: teamIds,
          managers: managerIds,
          createdByMembership: actorMembership.id,
        },
        populate: {
          company: true,
          teams: true,
          managers: { populate: { user: true } },
          createdByMembership: { populate: { user: true } },
        },
      });

      ctx.status = 201;
      ctx.body = {
        data: sanitizeProject(created),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, `Project key "${projectKey}" already exists in your company`);
      }
      throw err;
    }
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(PROJECT_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { managers: true },
    });
    if (!existing) {
      throw new NotFoundError('Project not found');
    }
    assertCanManageProject(actorMembership, existing);

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    assertOnlyAllowedKeys(
      body,
      [
        'name',
        'projectKey',
        'description',
        'status',
        'priority',
        'plannedStartDate',
        'targetEndDate',
        'actualStartDate',
        'actualEndDate',
        'teamDocumentIds',
        'managerDocumentIds',
      ],
      'Invalid fields for project update'
    );

    const updateData: Record<string, any> = {};

    if (body.name !== undefined) {
      updateData.name = requireNonEmptyString(body.name, 'name', { minLength: 2, maxLength: 150 });
    }
    if (body.projectKey !== undefined) {
      const key = normalizeProjectKey(body.projectKey);
      updateData.projectKey = key;
      updateData.projectKeyUnique = `${company.id}:${key}`;
    }
    if (body.description !== undefined) {
      updateData.description =
        optionalNullableString(body.description, 'description', { maxLength: 4000 }) ?? null;
    }
    if (body.status !== undefined) {
      updateData.status = validateEnum(body.status, PROJECT_STATUSES, 'status');
    }
    if (body.priority !== undefined) {
      updateData.priority = validateEnum(body.priority, PROJECT_PRIORITIES, 'priority');
    }
    if (body.plannedStartDate !== undefined) {
      updateData.plannedStartDate = validateOptionalDate(body.plannedStartDate, 'plannedStartDate') ?? null;
    }
    if (body.targetEndDate !== undefined) {
      updateData.targetEndDate = validateOptionalDate(body.targetEndDate, 'targetEndDate') ?? null;
    }
    if (body.actualStartDate !== undefined) {
      updateData.actualStartDate = validateOptionalDate(body.actualStartDate, 'actualStartDate') ?? null;
    }
    if (body.actualEndDate !== undefined) {
      updateData.actualEndDate = validateOptionalDate(body.actualEndDate, 'actualEndDate') ?? null;
    }

    const finalStart =
      updateData.plannedStartDate !== undefined ? updateData.plannedStartDate : existing.plannedStartDate;
    const finalEnd =
      updateData.targetEndDate !== undefined ? updateData.targetEndDate : existing.targetEndDate;
    if (finalStart && finalEnd && finalStart > finalEnd) {
      throw new ValidationError('targetEndDate must be on or after plannedStartDate');
    }

    if (body.teamDocumentIds !== undefined) {
      updateData.teams = await resolveCompanyTeams(Number(company.id), body.teamDocumentIds);
    }
    if (body.managerDocumentIds !== undefined) {
      updateData.managers = await resolveCompanyManagers(Number(company.id), body.managerDocumentIds);
    }

    try {
      const updated = await strapi.documents(PROJECT_UID).update({
        documentId: existing.documentId,
        data: updateData,
        populate: {
          company: true,
          teams: true,
          managers: { populate: { user: true } },
          createdByMembership: { populate: { user: true } },
        },
      });

      ctx.body = {
        data: sanitizeProject(updated),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'A project with this key already exists in your company');
      }
      throw err;
    }
  },

  async archive(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(PROJECT_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { managers: true },
    });
    if (!existing) {
      throw new NotFoundError('Project not found');
    }
    assertCanManageProject(actorMembership, existing);

    const updated = await strapi.documents(PROJECT_UID).update({
      documentId: existing.documentId,
      data: { status: 'ARCHIVED' },
      populate: {
        company: true,
        teams: true,
        managers: { populate: { user: true } },
        createdByMembership: { populate: { user: true } },
      },
    });

    ctx.body = {
      data: sanitizeProject(updated),
    };
  },

  async tracking(ctx: any) {
    const company = ctx.state.company;
    const documentId = String(ctx.params.documentId || '').trim();
    const todayKolkata = getAsiaKolkataDateString(new Date());

    const project = await strapi.db.query(PROJECT_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        company: true,
        teams: true,
        managers: { populate: { user: true } },
        createdByMembership: { populate: { user: true } },
      },
    });

    if (!project) {
      throw new NotFoundError('Project not found');
    }

    const [allocations, todayDailyLogs, recentDailyLogs, projectIssues] = await Promise.all([
      strapi.db.query(ALLOCATION_UID).findMany({
        where: { company: { id: company.id }, project: { id: project.id } },
        populate: {
          resourceMembership: { populate: { user: true } },
        },
        orderBy: [{ plannedStartDate: 'asc' }],
      }),
      strapi.db.query('api::daily-log.daily-log').findMany({
        where: {
          company: { id: company.id },
          updateDate: todayKolkata,
          $or: [{ project: { id: project.id } }, { project: null }],
        },
        populate: {
          resourceMembership: { populate: { user: true } },
        },
        orderBy: [{ updatedAt: 'desc' }],
      }),
      strapi.db.query('api::daily-log.daily-log').findMany({
        where: {
          company: { id: company.id },
          project: { id: project.id },
        },
        populate: {
          resourceMembership: { populate: { user: true } },
        },
        orderBy: [{ updateDate: 'desc' }, { updatedAt: 'desc' }],
        limit: 15,
      }),
      strapi.db.query('api::project-issue.project-issue').findMany({
        where: { company: { id: company.id }, project: { id: project.id } },
        populate: {
          reportedByMembership: { populate: { user: true } },
          assignedToMembership: { populate: { user: true } },
          resolvedByMembership: { populate: { user: true } },
          comments: {
            populate: {
              authorMembership: { populate: { user: true } },
            },
            orderBy: [{ createdAt: 'desc' }],
          },
        },
        orderBy: [{ updatedAt: 'desc' }],
      }),
    ]);

    // 1. Schedule / timeline health indicator (no percentages)
    let scheduleHealth:
      | 'NOT_STARTED'
      | 'ON_SCHEDULE'
      | 'DUE_SOON'
      | 'OVERDUE'
      | 'COMPLETED'
      | 'ON_HOLD'
      | 'ARCHIVED' = 'ON_SCHEDULE';
    if (project.status === 'COMPLETED') {
      scheduleHealth = 'COMPLETED';
    } else if (project.status === 'ON_HOLD') {
      scheduleHealth = 'ON_HOLD';
    } else if (project.status === 'ARCHIVED') {
      scheduleHealth = 'ARCHIVED';
    } else if (project.targetEndDate && String(project.targetEndDate).slice(0, 10) < todayKolkata) {
      scheduleHealth = 'OVERDUE';
    } else if (
      project.targetEndDate &&
      String(project.targetEndDate).slice(0, 10) <= addCalendarDays(todayKolkata, 7)
    ) {
      scheduleHealth = 'DUE_SOON';
    } else if (
      project.status === 'PLANNING' &&
      (!project.plannedStartDate || String(project.plannedStartDate).slice(0, 10) > todayKolkata) &&
      !project.actualStartDate
    ) {
      scheduleHealth = 'NOT_STARTED';
    }

    // 2. Map today's project-specific Daily Updates by resourceMembership.documentId
    const dailyUpdateByResource = new Map<string, any>();
    const formattedTodayUpdates: any[] = [];
    for (const log of todayDailyLogs as any[]) {
      const resDocId = log.resourceMembership?.documentId;
      const formatted = {
        documentId: log.documentId,
        updateDate: log.updateDate,
        status: log.status,
        completedWork: log.completedWork ?? '',
        plannedWork: log.plannedWork ?? '',
        additionalNotes: log.additionalNotes ?? null,
        issuesOrAssistanceNeeded: log.issuesOrAssistanceNeeded ?? null,
        submittedAt: log.submittedAt ?? null,
        updatedAt: log.updatedAt ?? null,
        resourceMembership: log.resourceMembership
          ? sanitizeCompanyMembership(log.resourceMembership)
          : null,
      };
      if (log.project?.id === project.id) {
        formattedTodayUpdates.push(formatted);
      }
      if (resDocId) {
        const existing = dailyUpdateByResource.get(resDocId);
        if (!existing || log.project?.id === project.id) {
          dailyUpdateByResource.set(resDocId, formatted);
        }
      }
    }

    // 3. Partition allocations into Active, Planned, On Hold, and Historical
    const activeResources: any[] = [];
    const plannedAllocations: any[] = [];
    const onHoldAllocations: any[] = [];
    const historicalAllocations: any[] = [];
    const resourceUpdateStatuses: any[] = [];
    const seenResourceUpdateStatuses = new Set<string>();

    for (const alloc of allocations as any[]) {
      const res = alloc.resourceMembership;
      const resDocId = res?.documentId ?? null;
      const isResourceActive = res?.status === 'ACTIVE' && res?.membershipType === 'RESOURCE';
      const start = alloc.plannedStartDate ? String(alloc.plannedStartDate).slice(0, 10) : '';
      const end = alloc.plannedEndDate ? String(alloc.plannedEndDate).slice(0, 10) : '';
      const coversToday = Boolean(start && end && start <= todayKolkata && end >= todayKolkata);

      const allocationInfo = {
        documentId: alloc.documentId,
        responsibility: alloc.responsibility,
        status: alloc.status,
        plannedStartDate: alloc.plannedStartDate,
        plannedEndDate: alloc.plannedEndDate,
        actualStartDate: alloc.actualStartDate ?? null,
        actualEndDate: alloc.actualEndDate ?? null,
      };

      const resourceInfo = res ? sanitizeCompanyMembership(res) : null;

      if (
        isResourceActive &&
        !['CANCELLED', 'COMPLETED'].includes(String(alloc.status)) &&
        resDocId &&
        !seenResourceUpdateStatuses.has(resDocId)
      ) {
        seenResourceUpdateStatuses.add(resDocId);
        resourceUpdateStatuses.push({
          resourceMembership: resourceInfo,
          allocationStatus: alloc.status,
          todayDailyUpdate: resDocId ? dailyUpdateByResource.get(resDocId) ?? null : null,
        });
      }

      if (isResourceActive && alloc.status === 'ACTIVE' && coversToday) {
        activeResources.push({
          resource: resourceInfo,
          allocation: allocationInfo,
          todayDailyUpdate: resDocId ? dailyUpdateByResource.get(resDocId) ?? null : null,
        });
      } else if (
        isResourceActive &&
        (alloc.status === 'PLANNED' || (alloc.status === 'ACTIVE' && start > todayKolkata))
      ) {
        plannedAllocations.push({
          resource: resourceInfo,
          allocation: allocationInfo,
        });
      } else if (alloc.status === 'ON_HOLD') {
        onHoldAllocations.push({
          resource: resourceInfo,
          allocation: allocationInfo,
        });
      } else {
        historicalAllocations.push({
          resource: resourceInfo,
          allocation: allocationInfo,
        });
      }
    }

    // 4. Format Project Issues and build real activity stream
    const activity: Array<{
      id: string;
      type: 'DAILY_UPDATE' | 'ISSUE_REPORTED' | 'ISSUE_COMMENT' | 'ISSUE_RESOLVED';
      timestamp: string;
      actorName: string;
      summary: string;
      href: string;
    }> = [];

    for (const log of recentDailyLogs as any[]) {
      activity.push({
        id: `log-${log.documentId}`,
        type: 'DAILY_UPDATE',
        timestamp: String(log.submittedAt || log.updatedAt || log.createdAt || ''),
        actorName: String(log.resourceMembership?.displayName ?? 'Resource'),
        summary: `${log.status === 'SUBMITTED' ? 'Submitted' : 'Saved draft'} daily update for ${log.updateDate}`,
        href: `/manager/daily-updates/${log.documentId}`,
      });
    }

    const formattedIssues = (projectIssues as any[]).map((iss) => {
      const comments = Array.isArray(iss.comments) ? iss.comments : [];
      const latestComment = comments[0] ?? null;

      activity.push({
        id: `iss-${iss.documentId}`,
        type: 'ISSUE_REPORTED',
        timestamp: String(iss.createdAt || ''),
        actorName: String(iss.reportedByMembership?.displayName ?? 'Resource'),
        summary: `Reported issue: ${iss.title}`,
        href: `/manager/issues/${iss.documentId}`,
      });

      if (iss.resolvedAt) {
        activity.push({
          id: `iss-res-${iss.documentId}`,
          type: 'ISSUE_RESOLVED',
          timestamp: String(iss.resolvedAt),
          actorName: String(iss.resolvedByMembership?.displayName ?? 'Manager'),
          summary: `Resolved issue: ${iss.title}`,
          href: `/manager/issues/${iss.documentId}`,
        });
      }

      for (const c of comments.slice(0, 5)) {
        if (c.isStatusEvent) continue;
        activity.push({
          id: `iss-c-${c.documentId}`,
          type: 'ISSUE_COMMENT',
          timestamp: String(c.createdAt || ''),
          actorName: String(c.authorMembership?.displayName ?? 'Member'),
          summary: `Commented on "${iss.title}"`,
          href: `/manager/issues/${iss.documentId}`,
        });
      }

      return {
        documentId: iss.documentId,
        title: String(iss.title ?? ''),
        description: String(iss.description ?? ''),
        category: String(iss.category ?? 'OTHER'),
        severity: String(iss.severity ?? 'MEDIUM'),
        status: String(iss.status ?? 'OPEN'),
        resolutionSummary: iss.resolutionSummary ?? null,
        acknowledgedAt: iss.acknowledgedAt ?? null,
        resolvedAt: iss.resolvedAt ?? null,
        reportedBy: iss.reportedByMembership
          ? sanitizeCompanyMembership(iss.reportedByMembership)
          : null,
        assignedTo: iss.assignedToMembership
          ? sanitizeCompanyMembership(iss.assignedToMembership)
          : null,
        resolvedBy: iss.resolvedByMembership
          ? sanitizeCompanyMembership(iss.resolvedByMembership)
          : null,
        commentsCount: comments.length,
        latestCommentAt: latestComment?.createdAt ?? null,
        createdAt: iss.createdAt ?? null,
        updatedAt: iss.updatedAt ?? null,
      };
    });

    activity.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

    const openIssuesCount = formattedIssues.filter(
      (i) => i.status === 'OPEN' || i.status === 'ACKNOWLEDGED' || i.status === 'IN_PROGRESS'
    ).length;

    ctx.body = {
      data: {
        asOfDate: todayKolkata,
        project: sanitizeProject(project),
        scheduleHealth,
        activeResources,
        plannedAllocations,
        onHoldAllocations,
        historicalAllocations,
        resourceUpdateStatuses,
        todayDailyUpdates: formattedTodayUpdates,
        recentDailyUpdates: (recentDailyLogs as any[]).map((log) => ({
          documentId: log.documentId,
          updateDate: log.updateDate,
          status: log.status,
          completedWork: log.completedWork ?? '',
          plannedWork: log.plannedWork ?? '',
          updatedAt: log.updatedAt ?? null,
          resourceMembership: log.resourceMembership
            ? sanitizeCompanyMembership(log.resourceMembership)
            : null,
        })),
        issueSummary: {
          totalIssues: formattedIssues.length,
          unresolvedCount: openIssuesCount,
          openCount: formattedIssues.filter((i) => i.status === 'OPEN').length,
          acknowledgedCount: formattedIssues.filter((i) => i.status === 'ACKNOWLEDGED').length,
          inProgressCount: formattedIssues.filter((i) => i.status === 'IN_PROGRESS').length,
          resolvedCount: formattedIssues.filter((i) => i.status === 'RESOLVED').length,
          closedCount: formattedIssues.filter((i) => i.status === 'CLOSED').length,
          criticalCount: formattedIssues.filter(
            (i) =>
              i.severity === 'CRITICAL' &&
              i.status !== 'RESOLVED' &&
              i.status !== 'CLOSED'
          ).length,
        },
        projectIssues: formattedIssues,
        recentActivity: activity.slice(0, 20),
      },
    };
  },
};
