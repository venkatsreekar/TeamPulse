import { errors } from '@strapi/utils';
import {
  clearCurrentFocusForTask,
  getUnsatisfiedDependenciesForStatus,
  pruneStaleFocusOnRead,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type TaskStatus,
} from '../../../utils/dependency-rules';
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

const TASK_UID = 'api::project-task.project-task';
const PROJECT_UID = 'api::project.project';
const TEAM_UID = 'api::team.team';
const ASSIGNMENT_UID = 'api::task-assignment.task-assignment';

function sanitizeTask(task: any, actorMembership?: any) {
  if (!task || typeof task !== 'object') return null;
  const isMgr = isManagerPortalMembership(actorMembership?.membershipType);
  const rawAssignments = Array.isArray(task.assignments) ? task.assignments : [];
  const visibleAssignments = isMgr
    ? rawAssignments
    : rawAssignments.filter(
        (a: any) => Number(a.resourceMembership?.id) === Number(actorMembership?.id)
      );

  return {
    documentId: task.documentId ?? null,
    title: String(task.title ?? ''),
    description: task.description ?? null,
    status: String(task.status ?? 'TODO') as TaskStatus,
    priority: String(task.priority ?? 'MEDIUM'),
    progressPercent: Number(task.progressPercent ?? 0),
    plannedStartDate: task.plannedStartDate ?? null,
    plannedDueDate: task.plannedDueDate ?? null,
    actualStartDate: task.actualStartDate ?? null,
    actualCompletedAt: task.actualCompletedAt ?? null,
    company: task.company ? sanitizeCompany(task.company) : null,
    project: task.project
      ? {
          documentId: task.project.documentId,
          name: task.project.name,
          projectKey: task.project.projectKey,
          status: task.project.status,
        }
      : null,
    team: task.team
      ? {
          documentId: task.team.documentId,
          name: task.team.name,
          status: task.team.status,
        }
      : null,
    createdByMembership: task.createdByMembership
      ? sanitizeCompanyMembership(task.createdByMembership)
      : null,
    assignments: visibleAssignments.map((a: any) => ({
      documentId: a.documentId,
      status: a.status,
      isCurrentFocus: Boolean(a.isCurrentFocus),
      focusChangedAt: a.focusChangedAt ?? null,
      assignedAt: a.assignedAt ?? null,
      resourceMembership: a.resourceMembership
        ? sanitizeCompanyMembership(a.resourceMembership)
        : null,
    })),
    createdAt: task.createdAt ?? null,
    updatedAt: task.updatedAt ?? null,
  };
}

function parseProgressPercent(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(num) || num < 0 || num > 100) {
    throw new ValidationError('progressPercent must be an integer between 0 and 100');
  }
  return num;
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const { page, pageSize } = parsePagination(ctx.query);

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';
    const priorityFilter = typeof ctx.query?.priority === 'string' ? ctx.query.priority.trim() : '';
    const projectFilter =
      typeof ctx.query?.projectDocumentId === 'string' ? ctx.query.projectDocumentId.trim() : '';
    const teamFilter =
      typeof ctx.query?.teamDocumentId === 'string' ? ctx.query.teamDocumentId.trim() : '';
    const search = typeof ctx.query?.q === 'string' ? ctx.query.q.trim().toLowerCase() : '';

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (statusFilter) where.status = validateEnum(statusFilter, TASK_STATUSES, 'status');
    if (priorityFilter) where.priority = validateEnum(priorityFilter, TASK_PRIORITIES, 'priority');
    if (projectFilter) where.project = { documentId: projectFilter };
    if (teamFilter) where.team = { documentId: teamFilter };

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      where.assignments = {
        resourceMembership: { id: actorMembership.id },
        status: { $in: ['ACTIVE', 'COMPLETED'] },
      };
    }

    const rows = await strapi.db.query(TASK_UID).findMany({
      where,
      populate: {
        company: true,
        project: true,
        team: true,
        createdByMembership: { populate: ['user'] },
        assignments: { populate: ['resourceMembership', 'projectAllocation', 'task'] },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const allAssigns = (rows as any[]).flatMap((r) => (Array.isArray(r.assignments) ? r.assignments : []));
    await pruneStaleFocusOnRead(strapi, allAssigns);

    const filtered = rows
      .map((r: any) => sanitizeTask(r, actorMembership))
      .filter((t: any): t is NonNullable<typeof t> => Boolean(t))
      .filter((t: any) => {
        if (!search) return true;
        return (
          t.title.toLowerCase().includes(search) ||
          String(t.description ?? '').toLowerCase().includes(search)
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

    const task = await strapi.db.query(TASK_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        company: true,
        project: true,
        team: true,
        createdByMembership: { populate: ['user'] },
        assignments: {
          populate: {
            resourceMembership: { populate: ['user'] },
            projectAllocation: true,
            task: true,
          },
        },
      },
    });

    if (!task) {
      throw new NotFoundError('Task not found');
    }

    if (Array.isArray(task.assignments)) {
      await pruneStaleFocusOnRead(strapi, task.assignments);
    }

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      const assigned = Array.isArray(task.assignments)
        ? task.assignments.some(
            (a: any) =>
              Number(a.resourceMembership?.id) === Number(actorMembership.id) &&
              (a.status === 'ACTIVE' || a.status === 'COMPLETED')
          )
        : false;
      if (!assigned) {
        throw new ForbiddenError('You can only view tasks assigned to you');
      }
    }

    ctx.body = {
      data: sanitizeTask(task, actorMembership),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const body = unwrapBodyData(ctx);

    assertOnlyAllowedKeys(
      body,
      [
        'title',
        'description',
        'projectDocumentId',
        'teamDocumentId',
        'status',
        'priority',
        'progressPercent',
        'plannedStartDate',
        'plannedDueDate',
      ],
      'Invalid fields for task creation'
    );

    const title = requireNonEmptyString(body.title, 'title', { minLength: 2, maxLength: 200 });
    const description =
      optionalNullableString(body.description, 'description', { maxLength: 4000 }) ?? null;
    const projectDocId = requireNonEmptyString(body.projectDocumentId, 'projectDocumentId');

    const project = await strapi.db.query(PROJECT_UID).findOne({
      where: { documentId: projectDocId, company: { id: company.id } },
      populate: ['teams', 'managers'],
    });

    if (!project) {
      throw new NotFoundError('Project not found in your company');
    }
    assertCanManageProject(ctx.state.membership, project);
    if (project.status === 'ARCHIVED') {
      throw new ValidationError('Cannot create tasks in an archived project');
    }

    let teamId: number | null = null;
    if (body.teamDocumentId !== undefined && body.teamDocumentId !== null && body.teamDocumentId !== '') {
      const teamDocId = String(body.teamDocumentId).trim();
      const team = await strapi.db.query(TEAM_UID).findOne({
        where: { documentId: teamDocId, company: { id: company.id } },
      });
      if (!team) {
        throw new NotFoundError('Team not found in your company');
      }
      const isAssociated = Array.isArray(project.teams)
        ? project.teams.some((t: any) => Number(t.id) === Number(team.id))
        : false;
      if (!isAssociated) {
        throw new ValidationError('Specified team is not associated with this project');
      }
      teamId = Number(team.id);
    }

    const status =
      body.status !== undefined ? validateEnum(body.status, TASK_STATUSES, 'status') : 'TODO';
    const priority =
      body.priority !== undefined
        ? validateEnum(body.priority, TASK_PRIORITIES, 'priority')
        : 'MEDIUM';
    const progressPercent =
      body.progressPercent !== undefined
        ? parseProgressPercent(body.progressPercent)
        : status === 'COMPLETED'
          ? 100
          : 0;

    const plannedStartDate = validateOptionalDate(body.plannedStartDate, 'plannedStartDate') ?? null;
    const plannedDueDate = validateOptionalDate(body.plannedDueDate, 'plannedDueDate') ?? null;
    if (plannedStartDate && plannedDueDate && plannedStartDate > plannedDueDate) {
      throw new ValidationError('plannedDueDate must be on or after plannedStartDate');
    }

    const nowIso = new Date().toISOString();
    const created = await strapi.documents(TASK_UID).create({
      data: {
        title,
        description,
        company: company.id,
        project: project.id,
        team: teamId,
        status,
        priority,
        progressPercent,
        plannedStartDate,
        plannedDueDate,
        actualStartDate: status === 'IN_PROGRESS' ? nowIso.slice(0, 10) : null,
        actualCompletedAt: status === 'COMPLETED' ? nowIso : null,
        createdByMembership: actorMembership.id,
      },
      populate: {
        company: true,
        project: true,
        team: true,
        createdByMembership: { populate: { user: true } },
        assignments: { populate: { resourceMembership: { populate: { user: true } } } },
      },
    });

    ctx.status = 201;
    ctx.body = {
      data: sanitizeTask(created, actorMembership),
    };
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(TASK_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        project: { populate: ['teams', 'managers'] },
        team: true,
        assignments: { populate: ['resourceMembership'] },
      },
    });

    if (!existing) {
      throw new NotFoundError('Task not found');
    }

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    const isMgr = isManagerPortalMembership(actorMembership.membershipType);
    if (isMgr) {
      assertCanManageProject(actorMembership, existing.project);
    }
    if (!isMgr) {
      const activeAssign = await strapi.db.query(ASSIGNMENT_UID).findOne({
        where: {
          company: { id: company.id },
          task: { id: existing.id },
          resourceMembership: { id: actorMembership.id },
          status: 'ACTIVE',
        },
      });
      if (!activeAssign) {
        throw new ForbiddenError('You can only update tasks actively assigned to you');
      }
      assertOnlyAllowedKeys(
        body,
        ['status', 'progressPercent'],
        'Resources can only update status and progressPercent on assigned tasks'
      );
      if (body.status === 'CANCELLED') {
        throw new ForbiddenError('Resources cannot cancel tasks');
      }
    } else {
      assertOnlyAllowedKeys(
        body,
        [
          'title',
          'description',
          'teamDocumentId',
          'status',
          'priority',
          'progressPercent',
          'plannedStartDate',
          'plannedDueDate',
          'actualStartDate',
        ],
        'Invalid fields for task update'
      );
    }

    const updateData: Record<string, any> = {};

    if (body.title !== undefined) {
      updateData.title = requireNonEmptyString(body.title, 'title', { minLength: 2, maxLength: 200 });
    }
    if (body.description !== undefined) {
      updateData.description =
        optionalNullableString(body.description, 'description', { maxLength: 4000 }) ?? null;
    }
    if (body.priority !== undefined) {
      updateData.priority = validateEnum(body.priority, TASK_PRIORITIES, 'priority');
    }
    if (body.progressPercent !== undefined) {
      updateData.progressPercent = parseProgressPercent(body.progressPercent);
    }
    if (body.plannedStartDate !== undefined) {
      updateData.plannedStartDate =
        validateOptionalDate(body.plannedStartDate, 'plannedStartDate') ?? null;
    }
    if (body.plannedDueDate !== undefined) {
      updateData.plannedDueDate = validateOptionalDate(body.plannedDueDate, 'plannedDueDate') ?? null;
    }
    if (body.actualStartDate !== undefined) {
      updateData.actualStartDate =
        validateOptionalDate(body.actualStartDate, 'actualStartDate') ?? null;
    }

    const finalStart =
      updateData.plannedStartDate !== undefined
        ? updateData.plannedStartDate
        : existing.plannedStartDate;
    const finalDue =
      updateData.plannedDueDate !== undefined ? updateData.plannedDueDate : existing.plannedDueDate;
    if (finalStart && finalDue && finalStart > finalDue) {
      throw new ValidationError('plannedDueDate must be on or after plannedStartDate');
    }

    if (body.teamDocumentId !== undefined) {
      if (body.teamDocumentId === null || body.teamDocumentId === '') {
        updateData.team = null;
      } else {
        const team = await strapi.db.query(TEAM_UID).findOne({
          where: { documentId: String(body.teamDocumentId).trim(), company: { id: company.id } },
        });
        if (!team) {
          throw new NotFoundError('Team not found in your company');
        }
        const isAssociated = Array.isArray(existing.project?.teams)
          ? existing.project.teams.some((t: any) => Number(t.id) === Number(team.id))
          : false;
        if (!isAssociated) {
          throw new ValidationError('Specified team is not associated with this project');
        }
        updateData.team = Number(team.id);
      }
    }

    let nextStatus = existing.status as TaskStatus;
    if (body.status !== undefined) {
      nextStatus = validateEnum(body.status, TASK_STATUSES, 'status');

      if (nextStatus !== existing.status) {
        const blockers = await getUnsatisfiedDependenciesForStatus(
          strapi,
          Number(existing.id),
          nextStatus
        );
        if (blockers.length > 0) {
          ctx.status = 409;
          ctx.body = {
            error: blockers[0].reason,
            code: 'BLOCKED_BY_DEPENDENCY',
            blockers,
          };
          return;
        }
      }

      updateData.status = nextStatus;
      const nowIso = new Date().toISOString();

      if (nextStatus === 'IN_PROGRESS' && !existing.actualStartDate && updateData.actualStartDate === undefined) {
        updateData.actualStartDate = nowIso.slice(0, 10);
      }
      if (nextStatus === 'COMPLETED') {
        updateData.actualCompletedAt = nowIso;
        if (updateData.progressPercent === undefined) {
          updateData.progressPercent = 100;
        }
      } else if (existing.status === 'COMPLETED') {
        // Reopening a completed task clears completion timestamp
        updateData.actualCompletedAt = null;
      }
    }

    const updated = await strapi.documents(TASK_UID).update({
      documentId: existing.documentId,
      data: updateData,
      populate: {
        company: true,
        project: true,
        team: true,
        createdByMembership: { populate: { user: true } },
        assignments: { populate: { resourceMembership: { populate: { user: true } } } },
      },
    });

    if (nextStatus !== 'IN_PROGRESS') {
      await clearCurrentFocusForTask(strapi, Number(existing.id));
    }

    ctx.body = {
      data: sanitizeTask(updated, actorMembership),
    };
  },

  async cancel(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(TASK_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { project: { populate: { managers: true } } },
    });
    if (!existing) {
      throw new NotFoundError('Task not found');
    }
    assertCanManageProject(actorMembership, existing.project);

    const updated = await strapi.documents(TASK_UID).update({
      documentId: existing.documentId,
      data: { status: 'CANCELLED' },
      populate: {
        company: true,
        project: true,
        team: true,
        createdByMembership: { populate: { user: true } },
        assignments: { populate: { resourceMembership: { populate: { user: true } } } },
      },
    });

    await clearCurrentFocusForTask(strapi, Number(existing.id));

    ctx.body = {
      data: sanitizeTask(updated, actorMembership),
    };
  },
};
