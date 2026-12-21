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
const ASSIGNMENT_UID = 'api::task-assignment.task-assignment';
const DEPENDENCY_UID = 'api::dependency.dependency';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';

const DAILY_LOG_STATUSES = ['DRAFT', 'SUBMITTED'] as const;

const DAILY_LOG_POPULATE = {
  company: true,
  resourceMembership: {
    populate: { user: true },
  },
  project: true,
  relatedAssignments: {
    populate: {
      task: {
        populate: { project: true },
      },
    },
  },
  relatedDependencies: {
    populate: {
      project: true,
      dependentTask: true,
      predecessorTask: true,
    },
  },
} as const;

function sanitizeDailyLog(entry: any) {
  if (!entry || typeof entry !== 'object') return null;

  return {
    documentId: entry.documentId ?? null,
    updateDate: entry.updateDate ?? null,
    completedWork: entry.completedWork ?? '',
    plannedWork: entry.plannedWork ?? '',
    additionalNotes: entry.additionalNotes ?? null,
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
    relatedAssignments: Array.isArray(entry.relatedAssignments)
      ? entry.relatedAssignments.map((a: any) => ({
          documentId: a.documentId,
          status: a.status,
          isCurrentFocus: Boolean(a.isCurrentFocus),
          task: a.task
            ? {
                documentId: a.task.documentId,
                title: a.task.title,
                status: a.task.status,
                project: a.task.project
                  ? {
                      documentId: a.task.project.documentId,
                      name: a.task.project.name,
                      projectKey: a.task.project.projectKey,
                    }
                  : null,
              }
            : null,
        }))
      : [],
    relatedDependencies: Array.isArray(entry.relatedDependencies)
      ? entry.relatedDependencies.map((d: any) => ({
          documentId: d.documentId,
          category: d.category,
          relationshipType: d.relationshipType ?? null,
          status: d.status,
          externalTitle: d.externalTitle ?? null,
          description: d.description ?? null,
          project: d.project
            ? {
                documentId: d.project.documentId,
                name: d.project.name,
                projectKey: d.project.projectKey,
              }
            : null,
          dependentTask: d.dependentTask
            ? {
                documentId: d.dependentTask.documentId,
                title: d.dependentTask.title,
                status: d.dependentTask.status,
              }
            : null,
          predecessorTask: d.predecessorTask
            ? {
                documentId: d.predecessorTask.documentId,
                title: d.predecessorTask.title,
                status: d.predecessorTask.status,
              }
            : null,
        }))
      : [],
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

async function resolveAndValidateAssignments(
  strapi: any,
  companyId: number,
  resourceMembershipId: number,
  rawIds: unknown,
  projectId: number | null
): Promise<number[]> {
  if (rawIds === undefined || rawIds === null) return [];
  if (!Array.isArray(rawIds)) {
    throw new ValidationError('relatedAssignmentDocumentIds must be an array');
  }

  const uniqueDocIds = Array.from(
    new Set(
      rawIds
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((item) => item.length > 0)
    )
  );

  if (uniqueDocIds.length === 0) return [];

  const assignments = await strapi.db.query(ASSIGNMENT_UID).findMany({
    where: {
      documentId: { $in: uniqueDocIds },
      company: { id: companyId },
      resourceMembership: { id: resourceMembershipId },
    },
    populate: {
      task: {
        populate: { project: true },
      },
    },
  });

  if (assignments.length !== uniqueDocIds.length) {
    throw new ValidationError(
      'One or more related task assignments were not found or do not belong to your active resource membership'
    );
  }

  if (projectId !== null) {
    for (const assignment of assignments) {
      if (assignment.task?.project?.id !== projectId) {
        throw new ValidationError(
          'Related task assignments for a project-specific daily update must belong to the selected project'
        );
      }
    }
  }

  return assignments.map((a: any) => a.id);
}

async function resolveAndValidateDependencies(
  strapi: any,
  companyId: number,
  rawIds: unknown,
  projectId: number | null
): Promise<number[]> {
  if (rawIds === undefined || rawIds === null) return [];
  if (!Array.isArray(rawIds)) {
    throw new ValidationError('relatedDependencyDocumentIds must be an array');
  }

  const uniqueDocIds = Array.from(
    new Set(
      rawIds
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((item) => item.length > 0)
    )
  );

  if (uniqueDocIds.length === 0) return [];

  const dependencies = await strapi.db.query(DEPENDENCY_UID).findMany({
    where: {
      documentId: { $in: uniqueDocIds },
      company: { id: companyId },
    },
    populate: {
      project: true,
    },
  });

  if (dependencies.length !== uniqueDocIds.length) {
    throw new ValidationError(
      'One or more related dependencies were not found in your company'
    );
  }

  if (projectId !== null) {
    for (const dep of dependencies) {
      if (dep.project?.id !== projectId) {
        throw new ValidationError(
          'Related dependencies for a project-specific daily update must belong to the selected project'
        );
      }
    }
  }

  return dependencies.map((d: any) => d.id);
}

async function getManagerTeamMemberIds(
  strapi: any,
  companyId: number,
  managerMembershipId: number
): Promise<number[]> {
  const teams = await strapi.db.query('api::team.team').findMany({
    where: {
      company: { id: companyId },
      managers: { id: managerMembershipId },
    },
    populate: { members: true },
  });
  const ids = new Set<number>();
  for (const t of teams as any[]) {
    if (!Array.isArray(t.members)) continue;
    for (const m of t.members) {
      if (m?.id) ids.add(Number(m.id));
    }
  }
  return Array.from(ids);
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
      const allowedTeamMemberIds =
        actorMembership.membershipType === 'MANAGER'
          ? await getManagerTeamMemberIds(strapi, company.id, actorMembership.id)
          : null;

      if (allowedTeamMemberIds !== null && allowedTeamMemberIds.length === 0) {
        return {
          data: [],
          meta: {
            pagination: { page, pageSize, pageCount: 0, total: 0 },
            todayKolkata: getAsiaKolkataDateString(),
          },
        };
      }

      const resourceFilter =
        typeof ctx.query?.resource === 'string' ? ctx.query.resource.trim() : '';
      if (resourceFilter) {
        const targetMembership = await strapi.db.query(MEMBERSHIP_UID).findOne({
          where: {
            documentId: resourceFilter,
            company: { id: company.id },
          },
        });
        if (
          !targetMembership ||
          (allowedTeamMemberIds !== null && !allowedTeamMemberIds.includes(Number(targetMembership.id)))
        ) {
          return {
            data: [],
            meta: {
              pagination: { page, pageSize, pageCount: 0, total: 0 },
              todayKolkata: getAsiaKolkataDateString(),
            },
          };
        }
        where.resourceMembership = { id: targetMembership.id };
      } else if (allowedTeamMemberIds !== null) {
        where.resourceMembership = { id: { $in: allowedTeamMemberIds } };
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
      where.project = { id: project.id };
    }

    const statusFilter =
      typeof ctx.query?.status === 'string' ? ctx.query.status.trim().toUpperCase() : '';
    if (statusFilter) {
      validateEnum(statusFilter, DAILY_LOG_STATUSES, 'status');
      where.status = statusFilter;
    }

    const updateDateFilter =
      typeof ctx.query?.updateDate === 'string' ? ctx.query.updateDate.trim() : '';
    if (updateDateFilter) {
      assertValidCalendarDate(updateDateFilter);
      where.updateDate = updateDateFilter;
    }

    const [entries, total] = await Promise.all([
      strapi.db.query(DAILY_LOG_UID).findMany({
        where,
        populate: DAILY_LOG_POPULATE,
        orderBy: [{ updateDate: 'desc' }, { updatedAt: 'desc' }],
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

    if (actorMembership.membershipType === 'MANAGER') {
      const allowedTeamMemberIds = await getManagerTeamMemberIds(
        strapi,
        company.id,
        actorMembership.id
      );
      if (!allowedTeamMemberIds.includes(Number(entry.resourceMembership?.id))) {
        ctx.status = 403;
        ctx.body = {
          data: null,
          error: {
            status: 403,
            name: 'ForbiddenError',
            message: 'You can only view daily updates from your team members',
            details: {},
          },
        };
        return;
      }
    }

    return {
      data: sanitizeDailyLog(entry),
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
        'status',
        'relatedAssignmentDocumentIds',
        'relatedDependencyDocumentIds',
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
    const status = body.status
      ? validateEnum(String(body.status).trim().toUpperCase(), DAILY_LOG_STATUSES, 'status')
      : 'DRAFT';

    const rawProjectDocId =
      typeof body.projectDocumentId === 'string' ? body.projectDocumentId.trim() : '';
    const project = rawProjectDocId
      ? await resolveAndValidateProjectForUpdate(
          strapi,
          company.id,
          actorMembership.id,
          rawProjectDocId,
          updateDate
        )
      : null;

    const [assignmentIds, dependencyIds] = await Promise.all([
      resolveAndValidateAssignments(
        strapi,
        company.id,
        actorMembership.id,
        body.relatedAssignmentDocumentIds,
        project?.id ?? null
      ),
      resolveAndValidateDependencies(
        strapi,
        company.id,
        body.relatedDependencyDocumentIds,
        project?.id ?? null
      ),
    ]);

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
          status,
          submittedAt: status === 'SUBMITTED' ? new Date().toISOString() : null,
          relatedAssignments: assignmentIds,
          relatedDependencies: dependencyIds,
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
        'status',
        'relatedAssignmentDocumentIds',
        'relatedDependencyDocumentIds',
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

    const assignmentIds =
      body.relatedAssignmentDocumentIds !== undefined
        ? await resolveAndValidateAssignments(
            strapi,
            company.id,
            actorMembership.id,
            body.relatedAssignmentDocumentIds,
            nextProject?.id ?? null
          )
        : (existing.relatedAssignments ?? []).map((a: any) => a.id);

    const dependencyIds =
      body.relatedDependencyDocumentIds !== undefined
        ? await resolveAndValidateDependencies(
            strapi,
            company.id,
            body.relatedDependencyDocumentIds,
            nextProject?.id ?? null
          )
        : (existing.relatedDependencies ?? []).map((d: any) => d.id);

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
          status: nextStatus,
          submittedAt: nextSubmittedAt,
          relatedAssignments: assignmentIds,
          relatedDependencies: dependencyIds,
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
