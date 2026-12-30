import { errors } from '@strapi/utils';
import { intervalsOverlap } from '../../../utils/allocation-capacity';
import { assertValidCalendarDate, getAsiaKolkataDateString } from '../../../utils/date';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import {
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
} from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const DAILY_LOG_UID = 'api::daily-log.daily-log';
const PROJECT_UID = 'api::project.project';
const ALLOCATION_UID = 'api::project-allocation.project-allocation';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';

const DAILY_LOG_STATUSES = ['DRAFT', 'SUBMITTED'] as const;

const DAILY_LOG_POPULATE = {
  company: true,
  resourceMembership: {
    populate: { user: true },
  },
  project: true,
} as const;

function sanitizeDailyLog(entry: any) {
  if (!entry || typeof entry !== 'object') return null;

  return {
    documentId: entry.documentId ?? null,
    updateDate: entry.updateDate ?? null,
    completedWork: entry.completedWork ?? '',
    plannedWork: entry.plannedWork ?? '',
    additionalNotes: entry.additionalNotes ?? null,
    issuesOrAssistanceNeeded: entry.issuesOrAssistanceNeeded ?? null,
    status: entry.status ?? 'DRAFT',
    submittedAt: entry.submittedAt ?? null,
    isGeneral: !entry.project,
    company: entry.company ? sanitizeCompany(entry.company) : null,
    resourceMembership: entry.resourceMembership
      ? sanitizeCompanyMembership(entry.resourceMembership)
      : null,
    project: entry.project
      ? {
          documentId: entry.project.documentId,
          name: entry.project.name,
          projectKey: entry.project.projectKey,
          status: entry.project.status,
        }
      : null,
    createdAt: entry.createdAt ?? null,
    updatedAt: entry.updatedAt ?? null,
  };
}

function buildUniqueKey(
  resourceMembershipId: number,
  updateDate: string,
  projectId: number | null
): string {
  return `${resourceMembershipId}:${updateDate}:${projectId ?? 'GENERAL'}`;
}

function assertValidUpdateDate(rawDate: unknown): string {
  const dateStr = requireNonEmptyString(rawDate, 'updateDate', { maxLength: 20 });
  assertValidCalendarDate(dateStr);
  const todayKolkata = getAsiaKolkataDateString();
  if (dateStr > todayKolkata) {
    throw new ValidationError(
      `Update date (${dateStr}) cannot be in the future relative to Asia/Kolkata (${todayKolkata})`
    );
  }
  return dateStr;
}

async function resolveAndValidateProjectForUpdate(
  strapi: any,
  companyId: number,
  resourceMembershipId: number,
  projectDocumentId: string,
  updateDate: string
) {
  const project = await strapi.db.query(PROJECT_UID).findOne({
    where: {
      documentId: projectDocumentId,
      company: { id: companyId },
    },
  });

  if (!project) {
    throw new NotFoundError('Project not found in your company');
  }

  const allocations = await strapi.db.query(ALLOCATION_UID).findMany({
    where: {
      company: { id: companyId },
      resourceMembership: { id: resourceMembershipId },
      project: { id: project.id },
      status: { $in: ['PLANNED', 'ACTIVE', 'COMPLETED'] },
    },
  });

  const hasCoveringAllocation = allocations.some((alloc: any) =>
    intervalsOverlap(updateDate, updateDate, alloc.plannedStartDate, alloc.plannedEndDate)
  );

  if (!hasCoveringAllocation) {
    throw new ForbiddenError(
      'You must have a valid ProjectAllocation covering the update date to submit a project-specific daily update'
    );
  }

  return project;
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const { page, pageSize } = parsePagination(ctx.query);

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (isManagerPortalMembership(actorMembership.membershipType)) {
      const resourceFilter =
        typeof ctx.query?.resource === 'string' ? ctx.query.resource.trim() : '';
      if (resourceFilter) {
        const targetMembership = await strapi.db.query(MEMBERSHIP_UID).findOne({
          where: {
            documentId: resourceFilter,
            company: { id: company.id },
          },
        });
        if (!targetMembership) {
          return {
            data: [],
            meta: {
              pagination: { page, pageSize, pageCount: 0, total: 0 },
              todayKolkata: getAsiaKolkataDateString(),
            },
          };
        }
        where.resourceMembership = { id: targetMembership.id };
      }
    } else {
      // Resource portal: strictly scoped to own updates
      where.resourceMembership = { id: actorMembership.id };
    }

    const projectFilter =
      typeof ctx.query?.project === 'string' ? ctx.query.project.trim() : '';
    if (projectFilter === 'GENERAL') {
      where.project = null;
    } else if (projectFilter) {
      const project = await strapi.db.query(PROJECT_UID).findOne({
        where: {
          documentId: projectFilter,
          company: { id: company.id },
        },
      });
      if (!project) {
        return {
          data: [],
          meta: {
            pagination: { page, pageSize, pageCount: 0, total: 0 },
            todayKolkata: getAsiaKolkataDateString(),
          },
        };
      }
      const projectAllocations = await strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          project: { id: project.id },
          status: { $in: ['ACTIVE', 'PLANNED', 'ON_HOLD'] },
        },
        populate: { resourceMembership: true },
      });
      const projectResourceIds = Array.from(
        new Set(
          (projectAllocations as any[])
            .map((allocation) => allocation.resourceMembership?.id)
            .filter((id): id is number => typeof id === 'number')
        )
      );

      if (projectResourceIds.length === 0) {
        return {
          data: [],
          meta: {
            pagination: { page, pageSize, pageCount: 0, total: 0 },
            todayKolkata: getAsiaKolkataDateString(),
          },
        };
      }

      const resourceScope = where.resourceMembership?.id;
      const scopedResourceIds = resourceScope
        ? projectResourceIds.filter((id) => Number(id) === Number(resourceScope))
        : projectResourceIds;
      if (scopedResourceIds.length === 0) {
        return {
          data: [],
          meta: {
            pagination: { page, pageSize, pageCount: 0, total: 0 },
            todayKolkata: getAsiaKolkataDateString(),
          },
        };
      }

      where.resourceMembership = { id: { $in: scopedResourceIds } };
      where.$or = [{ project: { id: project.id } }, { project: null }];
    }

    const statusFilter =
      typeof ctx.query?.status === 'string' ? ctx.query.status.trim().toUpperCase() : '';
    if (isManagerPortalMembership(actorMembership.membershipType)) {
      where.status = 'SUBMITTED';
    } else if (statusFilter) {
      validateEnum(statusFilter, DAILY_LOG_STATUSES, 'status');
      where.status = statusFilter;
    }

    const updateDateFilter =
      typeof ctx.query?.updateDate === 'string' ? ctx.query.updateDate.trim() : '';
    if (updateDateFilter) {
      assertValidCalendarDate(updateDateFilter);
      where.updateDate = updateDateFilter;
    }

    const search = typeof ctx.query?.search === 'string' ? ctx.query.search.trim() : '';
    if (search) {
      where.$or = [
        { completedWork: { $containsi: search } },
        { plannedWork: { $containsi: search } },
        { additionalNotes: { $containsi: search } },
        { issuesOrAssistanceNeeded: { $containsi: search } },
        { resourceMembership: { displayName: { $containsi: search } } },
        { project: { name: { $containsi: search } } },
        { project: { projectKey: { $containsi: search } } },
      ];
    }

    const sortDirRaw = typeof ctx.query?.sortDir === 'string' ? ctx.query.sortDir.trim().toLowerCase() : 'desc';
    const sortDir = sortDirRaw === 'asc' ? 'asc' : 'desc';
    const sortByRaw = typeof ctx.query?.sortBy === 'string' ? ctx.query.sortBy.trim() : 'updateDate';
    const orderBy: Array<Record<string, 'asc' | 'desc'>> =
      sortByRaw === 'status'
        ? [{ status: sortDir }, { updateDate: 'desc' }]
        : sortByRaw === 'submittedAt'
          ? [{ submittedAt: sortDir }, { updateDate: 'desc' }]
          : sortByRaw === 'createdAt'
            ? [{ createdAt: sortDir }]
            : [{ updateDate: sortDir }, { updatedAt: sortDir }];

    const [entries, total] = await Promise.all([
      strapi.db.query(DAILY_LOG_UID).findMany({
        where,
        populate: DAILY_LOG_POPULATE,
        orderBy,
        offset: (page - 1) * pageSize,
        limit: pageSize,
      }),
      strapi.db.query(DAILY_LOG_UID).count({ where }),
    ]);

    return {
      data: entries.map(sanitizeDailyLog),
      meta: {
        pagination: {
          page,
          pageSize,
          pageCount: Math.ceil(total / pageSize),
          total,
        },
        todayKolkata: getAsiaKolkataDateString(),
      },
    };
  },

  async findOne(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = ctx.params?.documentId;

    if (!documentId) {
      throw new ValidationError('Daily update documentId is required');
    }

    const entry = await strapi.db.query(DAILY_LOG_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: DAILY_LOG_POPULATE,
    });

    if (!entry) {
      throw new NotFoundError('Daily update not found');
    }

    if (
      !isManagerPortalMembership(actorMembership.membershipType) &&
      entry.resourceMembership?.id !== actorMembership.id
    ) {
      throw new ForbiddenError('You can only view your own daily updates');
    }

    return {
      data: sanitizeDailyLog(entry),
    };
  },

  async missing(ctx: any) {
    const company = ctx.state.company;
    const todayKolkata = getAsiaKolkataDateString();
    const rawDate =
      typeof ctx.query?.updateDate === 'string' && ctx.query.updateDate.trim()
        ? ctx.query.updateDate.trim()
        : todayKolkata;
    const updateDate = assertValidUpdateDate(rawDate);

    const projectFilter =
      typeof ctx.query?.project === 'string' ? ctx.query.project.trim() : '';
    let filteredProjectId: number | null = null;
    if (projectFilter) {
      const targetProject = await strapi.db.query(PROJECT_UID).findOne({
        where: { documentId: projectFilter, company: { id: company.id } },
      });
      if (!targetProject) {
        ctx.body = {
          data: [],
          meta: { updateDate, todayKolkata, expectedCount: 0, submittedCount: 0, missingCount: 0 },
        };
        return;
      }
      filteredProjectId = Number(targetProject.id);
    }

    const allocWhere: Record<string, any> = {
      company: { id: company.id },
      status: 'ACTIVE',
    };
    if (filteredProjectId !== null) {
      allocWhere.project = { id: filteredProjectId };
    }

    const [allocations, logs] = await Promise.all([
      strapi.db.query(ALLOCATION_UID).findMany({
        where: allocWhere,
        populate: {
          resourceMembership: { populate: { user: true } },
          project: true,
        },
        orderBy: [{ plannedStartDate: 'asc' }],
      }),
      strapi.db.query(DAILY_LOG_UID).findMany({
        where: {
          company: { id: company.id },
          updateDate,
        },
        populate: {
          resourceMembership: true,
          project: true,
        },
      }),
    ]);

    const logByPair = new Map<string, any>();
    const submittedGeneralByResource = new Set<number>();
    const draftGeneralByResource = new Set<number>();
    for (const log of logs as any[]) {
      if (!log.resourceMembership) continue;
      const resourceId = Number(log.resourceMembership.id);
      if (!log.project) {
        if (log.status === 'SUBMITTED') submittedGeneralByResource.add(resourceId);
        if (log.status === 'DRAFT') draftGeneralByResource.add(resourceId);
        continue;
      }
      if (filteredProjectId !== null && Number(log.project.id) !== filteredProjectId) continue;
      const key = `${resourceId}:${log.project.id}`;
      logByPair.set(key, log);
    }

    const seenPairs = new Set<string>();
    const missingItems: any[] = [];
    let expectedCount = 0;
    let submittedCount = 0;

    for (const alloc of allocations as any[]) {
      const res = alloc.resourceMembership;
      const proj = alloc.project;
      if (!res || !proj) continue;
      if (res.status !== 'ACTIVE' || res.membershipType !== 'RESOURCE') continue;
      if (proj.status === 'ARCHIVED') continue;
      if (!intervalsOverlap(updateDate, updateDate, alloc.plannedStartDate, alloc.plannedEndDate)) {
        continue;
      }

      const key = `${res.id}:${proj.id}`;
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      expectedCount += 1;

      const existingLog = logByPair.get(key);
      if (submittedGeneralByResource.has(Number(res.id)) || (existingLog && existingLog.status === 'SUBMITTED')) {
        submittedCount += 1;
        continue;
      }

      missingItems.push({
        resourceMembership: sanitizeCompanyMembership(res),
        project: {
          documentId: proj.documentId,
          name: proj.name,
          projectKey: proj.projectKey,
          status: proj.status,
        },
        allocation: {
          documentId: alloc.documentId,
          responsibility: alloc.responsibility,
          plannedStartDate: alloc.plannedStartDate,
          plannedEndDate: alloc.plannedEndDate,
        },
        updateStatus:
          existingLog || draftGeneralByResource.has(Number(res.id)) ? 'DRAFT' : 'MISSING',
        draftDocumentId:
          existingLog?.documentId ?? (draftGeneralByResource.has(Number(res.id)) ?
            logs.find(
              (log: any) =>
                !log.project &&
                Number(log.resourceMembership?.id) === Number(res.id) &&
                log.status === 'DRAFT'
            )?.documentId ?? null : null),
      });
    }

    ctx.body = {
      data: missingItems,
      meta: {
        updateDate,
        todayKolkata,
        expectedCount,
        submittedCount,
        missingCount: missingItems.length,
      },
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;

    if (actorMembership.membershipType !== 'RESOURCE') {
      throw new ForbiddenError('Only active Resource accounts can create daily updates');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      [
        'projectDocumentId',
        'updateDate',
        'completedWork',
        'plannedWork',
        'additionalNotes',
        'issuesOrAssistanceNeeded',
        'status',
      ],
      'Disallowed fields in daily update payload'
    );

    const updateDate = assertValidUpdateDate(body.updateDate);
    const completedWork = requireNonEmptyString(body.completedWork, 'completedWork', {
      maxLength: 5000,
    });
    const plannedWork = requireNonEmptyString(body.plannedWork, 'plannedWork', { maxLength: 5000 });
    const additionalNotes = optionalNullableString(body.additionalNotes, 'additionalNotes', {
      maxLength: 3000,
    });
    const issuesOrAssistanceNeeded = optionalNullableString(
      body.issuesOrAssistanceNeeded,
      'issuesOrAssistanceNeeded',
      { maxLength: 3000 }
    );
    const status = 'SUBMITTED' as const;

    const rawProjectDocId =
      typeof body.projectDocumentId === 'string' ? body.projectDocumentId.trim() : '';
    if (!rawProjectDocId) {
      throw new ValidationError('Please select an assigned project for your daily update');
    }
    const project = await resolveAndValidateProjectForUpdate(
      strapi,
      company.id,
      actorMembership.id,
      rawProjectDocId,
      updateDate
    );

    const uniqueKey = buildUniqueKey(actorMembership.id, updateDate, project?.id ?? null);
    const existing = await strapi.db.query(DAILY_LOG_UID).findOne({
      where: { uniqueKey },
    });
    if (existing) {
      throwConflict(
        ctx,
        project
          ? `A daily update already exists for ${project.name} on ${updateDate}`
          : `A general daily update already exists for ${updateDate}`
      );
    }

    let created: any;
    try {
      created = await strapi.documents(DAILY_LOG_UID).create({
        data: {
          company: company.id,
          resourceMembership: actorMembership.id,
          project: project ? project.id : null,
          updateDate,
          completedWork,
          plannedWork,
          additionalNotes: additionalNotes ?? null,
          issuesOrAssistanceNeeded: issuesOrAssistanceNeeded ?? null,
          status,
          submittedAt: status === 'SUBMITTED' ? new Date().toISOString() : null,
          uniqueKey,
        },
        populate: DAILY_LOG_POPULATE,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throwConflict(ctx, 'A daily update for this scope and date already exists');
      }
      throw error;
    }

    ctx.status = 201;
    return {
      data: sanitizeDailyLog(created),
    };
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = ctx.params?.documentId;

    if (!documentId) {
      throw new ValidationError('Daily update documentId is required');
    }

    if (actorMembership.membershipType !== 'RESOURCE') {
      throw new ForbiddenError('Managers cannot edit or impersonate Resource daily updates');
    }

    const existing = await strapi.db.query(DAILY_LOG_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: DAILY_LOG_POPULATE,
    });

    if (!existing) {
      throw new NotFoundError('Daily update not found');
    }

    if (existing.resourceMembership?.id !== actorMembership.id) {
      throw new ForbiddenError('You can only edit your own daily updates');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      [
        'projectDocumentId',
        'updateDate',
        'completedWork',
        'plannedWork',
        'additionalNotes',
        'issuesOrAssistanceNeeded',
        'status',
      ],
      'Disallowed fields in daily update payload'
    );

    const nextUpdateDate =
      body.updateDate !== undefined
        ? assertValidUpdateDate(body.updateDate)
        : existing.updateDate;

    let nextProject = existing.project ?? null;
    if (body.projectDocumentId !== undefined) {
      if (existing.status === 'SUBMITTED') {
        const nextDocId =
          typeof body.projectDocumentId === 'string' ? body.projectDocumentId.trim() : null;
        const currDocId = existing.project?.documentId ?? null;
        if (nextDocId !== currDocId) {
          throw new ValidationError('Cannot change project on an already submitted daily update');
        }
      } else {
        const rawProjectDocId =
          typeof body.projectDocumentId === 'string' ? body.projectDocumentId.trim() : '';
        nextProject = rawProjectDocId
          ? await resolveAndValidateProjectForUpdate(
              strapi,
              company.id,
              actorMembership.id,
              rawProjectDocId,
              nextUpdateDate
            )
          : null;
      }
    } else if (nextProject && body.updateDate !== undefined) {
      if (existing.status === 'SUBMITTED' && nextUpdateDate !== existing.updateDate) {
        throw new ValidationError('Cannot change updateDate on an already submitted daily update');
      }
      await resolveAndValidateProjectForUpdate(
        strapi,
        company.id,
        actorMembership.id,
        nextProject.documentId,
        nextUpdateDate
      );
    }

    if (existing.status === 'SUBMITTED' && nextUpdateDate !== existing.updateDate) {
      throw new ValidationError('Cannot change updateDate on an already submitted daily update');
    }

    const nextCompletedWork =
      body.completedWork !== undefined
        ? requireNonEmptyString(body.completedWork, 'completedWork', { maxLength: 5000 })
        : existing.completedWork;

    const nextPlannedWork =
      body.plannedWork !== undefined
        ? requireNonEmptyString(body.plannedWork, 'plannedWork', { maxLength: 5000 })
        : existing.plannedWork;

    const nextAdditionalNotes =
      body.additionalNotes !== undefined
        ? optionalNullableString(body.additionalNotes, 'additionalNotes', { maxLength: 3000 })
        : existing.additionalNotes;

    const nextIssuesOrAssistanceNeeded =
      body.issuesOrAssistanceNeeded !== undefined
        ? optionalNullableString(body.issuesOrAssistanceNeeded, 'issuesOrAssistanceNeeded', {
            maxLength: 3000,
          })
        : existing.issuesOrAssistanceNeeded;

    let nextStatus = existing.status;
    let nextSubmittedAt = existing.submittedAt;
    if (body.status !== undefined) {
      const requestedStatus = validateEnum(
        String(body.status).trim().toUpperCase(),
        DAILY_LOG_STATUSES,
        'status'
      );
      if (existing.status === 'SUBMITTED' && requestedStatus === 'DRAFT') {
        throw new ValidationError('Submitted daily updates cannot be reverted to DRAFT');
      }
      nextStatus = requestedStatus;
      if (requestedStatus === 'SUBMITTED' && !nextSubmittedAt) {
        nextSubmittedAt = new Date().toISOString();
      }
    }

    const nextUniqueKey = buildUniqueKey(
      actorMembership.id,
      nextUpdateDate,
      nextProject?.id ?? null
    );

    if (nextUniqueKey !== existing.uniqueKey) {
      const conflictEntry = await strapi.db.query(DAILY_LOG_UID).findOne({
        where: { uniqueKey: nextUniqueKey },
      });
      if (conflictEntry && conflictEntry.documentId !== existing.documentId) {
        throwConflict(ctx, 'A daily update for this scope and date already exists');
      }
    }

    let updated: any;
    try {
      updated = await strapi.documents(DAILY_LOG_UID).update({
        documentId,
        data: {
          project: nextProject ? nextProject.id : null,
          updateDate: nextUpdateDate,
          completedWork: nextCompletedWork,
          plannedWork: nextPlannedWork,
          additionalNotes: nextAdditionalNotes ?? null,
          issuesOrAssistanceNeeded: nextIssuesOrAssistanceNeeded ?? null,
          status: nextStatus,
          submittedAt: nextSubmittedAt,
          uniqueKey: nextUniqueKey,
        },
        populate: DAILY_LOG_POPULATE,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throwConflict(ctx, 'A daily update for this scope and date already exists');
      }
      throw error;
    }

    return {
      data: sanitizeDailyLog(updated),
    };
  },

  async submit(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = ctx.params?.documentId;

    if (!documentId) {
      throw new ValidationError('Daily update documentId is required');
    }

    if (actorMembership.membershipType !== 'RESOURCE') {
      throw new ForbiddenError('Only the authoring Resource can submit a daily update');
    }

    const existing = await strapi.db.query(DAILY_LOG_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: DAILY_LOG_POPULATE,
    });

    if (!existing) {
      throw new NotFoundError('Daily update not found');
    }

    if (existing.resourceMembership?.id !== actorMembership.id) {
      throw new ForbiddenError('You can only submit your own daily updates');
    }

    if (existing.status === 'SUBMITTED') {
      throwConflict(ctx, 'Daily update has already been submitted');
    }

    if (existing.project) {
      await resolveAndValidateProjectForUpdate(
        strapi,
        company.id,
        actorMembership.id,
        existing.project.documentId,
        existing.updateDate
      );
    }

    const updated = await strapi.documents(DAILY_LOG_UID).update({
      documentId,
      data: {
        status: 'SUBMITTED',
        submittedAt: new Date().toISOString(),
      },
      populate: DAILY_LOG_POPULATE,
    });

    return {
      data: sanitizeDailyLog(updated),
    };
  },
};
