import { errors } from '@strapi/utils';
import { intervalsOverlap } from '../../../utils/allocation-capacity';
import {
  computeTaskScheduleState,
  TASK_SCHEDULE_STATE_LABELS,
} from '../../../utils/dashboard-helpers';
import { getAsiaKolkataDateString } from '../../../utils/date';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import { pruneStaleFocusOnRead } from '../../../utils/dependency-rules';
import { assertCanManageProject, isManagerPortalMembership, sanitizeCompanyMembership } from '../../../utils/tenancy';
import { assertOnlyAllowedKeys, parsePagination, requireNonEmptyString, unwrapBodyData } from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const ASSIGNMENT_UID = 'api::task-assignment.task-assignment';
const TASK_UID = 'api::project-task.project-task';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const ALLOCATION_UID = 'api::project-allocation.project-allocation';

function sanitizeAssignment(a: any) {
  if (!a || typeof a !== 'object') return null;
  return {
    documentId: a.documentId ?? null,
    status: String(a.status ?? 'ACTIVE'),
    isCurrentFocus: Boolean(a.isCurrentFocus),
    focusChangedAt: a.focusChangedAt ?? null,
    assignedAt: a.assignedAt ?? null,
    startedAt: a.startedAt ?? null,
    completedAt: a.completedAt ?? null,
    task: a.task
      ? {
          documentId: a.task.documentId,
          title: a.task.title,
          status: a.task.status,
          priority: a.task.priority,
          plannedStartDate: a.task.plannedStartDate ?? null,
          plannedDueDate: a.task.plannedDueDate ?? null,
          actualCompletedAt: a.task.actualCompletedAt ?? null,
          scheduleState: computeTaskScheduleState(a.task, getAsiaKolkataDateString(new Date())),
          scheduleStateLabel:
            TASK_SCHEDULE_STATE_LABELS[
              computeTaskScheduleState(a.task, getAsiaKolkataDateString(new Date()))
            ],
          updatedAt: a.task.updatedAt ?? null,
          project: a.task.project
            ? {
                documentId: a.task.project.documentId,
                name: a.task.project.name,
                projectKey: a.task.project.projectKey,
              }
            : null,
        }
      : null,
    resourceMembership: a.resourceMembership
      ? sanitizeCompanyMembership(a.resourceMembership)
      : null,
    projectAllocation: a.projectAllocation
      ? {
          documentId: a.projectAllocation.documentId,
          responsibility: a.projectAllocation.responsibility,
          status: a.projectAllocation.status,
          plannedStartDate: a.projectAllocation.plannedStartDate,
          plannedEndDate: a.projectAllocation.plannedEndDate,
        }
      : null,
    assignedByMembership: a.assignedByMembership
      ? sanitizeCompanyMembership(a.assignedByMembership)
      : null,
    focusChangedByMembership: a.focusChangedByMembership
      ? sanitizeCompanyMembership(a.focusChangedByMembership)
      : null,
  };
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const { page, pageSize } = parsePagination(ctx.query);

    const taskFilter =
      typeof ctx.query?.taskDocumentId === 'string' ? ctx.query.taskDocumentId.trim() : '';
    const resourceFilter =
      typeof ctx.query?.resourceDocumentId === 'string' ? ctx.query.resourceDocumentId.trim() : '';
    const projectFilter =
      typeof ctx.query?.projectDocumentId === 'string' ? ctx.query.projectDocumentId.trim() : '';
    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (taskFilter) where.task = { documentId: taskFilter };
    if (projectFilter) where.task = { ...(where.task ?? {}), project: { documentId: projectFilter } };
    if (statusFilter) where.status = statusFilter;

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      where.resourceMembership = { id: actorMembership.id };
    } else if (resourceFilter) {
      where.resourceMembership = { documentId: resourceFilter };
    }

    const rows = await strapi.db.query(ASSIGNMENT_UID).findMany({
      where,
      populate: {
        task: { populate: ['project'] },
        resourceMembership: { populate: ['user'] },
        projectAllocation: true,
        assignedByMembership: { populate: ['user'] },
        focusChangedByMembership: { populate: ['user'] },
      },
      orderBy: { assignedAt: 'desc' },
    });

    await pruneStaleFocusOnRead(strapi, rows);

    const total = rows.length;
    const start = (page - 1) * pageSize;

    ctx.body = {
      data: rows.slice(start, start + pageSize).map(sanitizeAssignment),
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

    const row = await strapi.db.query(ASSIGNMENT_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        task: { populate: ['project'] },
        resourceMembership: { populate: ['user'] },
        projectAllocation: true,
        assignedByMembership: { populate: ['user'] },
        focusChangedByMembership: { populate: ['user'] },
      },
    });

    if (!row) {
      throw new NotFoundError('Task assignment not found');
    }

    if (
      !isManagerPortalMembership(actorMembership.membershipType) &&
      Number(row.resourceMembership?.id) !== Number(actorMembership.id)
    ) {
      throw new ForbiddenError('You can only view your own task assignments');
    }

    await pruneStaleFocusOnRead(strapi, [row]);

    ctx.body = {
      data: sanitizeAssignment(row),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const body = unwrapBodyData(ctx);

    assertOnlyAllowedKeys(
      body,
      ['taskDocumentId', 'resourceDocumentId', 'projectAllocationDocumentId'],
      'Invalid fields for task assignment'
    );

    const taskDocId = requireNonEmptyString(body.taskDocumentId, 'taskDocumentId');
    const resourceDocId = requireNonEmptyString(body.resourceDocumentId, 'resourceDocumentId');
    const allocDocId =
      typeof body.projectAllocationDocumentId === 'string' && body.projectAllocationDocumentId.trim()
        ? body.projectAllocationDocumentId.trim()
        : null;

    const [task, resource] = await Promise.all([
      strapi.db.query(TASK_UID).findOne({
        where: { documentId: taskDocId, company: { id: company.id } },
        populate: { project: { populate: { managers: true } } },
      }),
      strapi.db.query(MEMBERSHIP_UID).findOne({
        where: { documentId: resourceDocId, company: { id: company.id } },
        populate: ['user'],
      }),
    ]);

    if (!task) {
      throw new NotFoundError('Task not found in your company');
    }
    assertCanManageProject(ctx.state.membership, task.project);
    if (task.status === 'CANCELLED') {
      throw new ValidationError('Cannot assign Resources to a cancelled task');
    }
    if (!resource) {
      throw new NotFoundError('Resource membership not found in your company');
    }
    if (resource.membershipType !== 'RESOURCE') {
      throw new ValidationError('Only RESOURCE memberships can be assigned to tasks');
    }
    if (resource.status !== 'ACTIVE' || resource.user?.blocked) {
      throw new ValidationError('Inactive Resource memberships cannot be assigned to tasks');
    }

    const allocWhere: Record<string, any> = {
      company: { id: company.id },
      resourceMembership: { id: resource.id },
      project: { id: task.project.id },
      status: 'ACTIVE',
    };
    if (allocDocId) {
      allocWhere.documentId = allocDocId;
    }

    const allocation = await strapi.db.query(ALLOCATION_UID).findOne({
      where: allocWhere,
    });

    if (!allocation) {
      throw new ValidationError(
        'Resource must have an ACTIVE ProjectAllocation on this project before task assignment'
      );
    }

    if (task.plannedStartDate && task.plannedDueDate) {
      const aStart = String(allocation.plannedStartDate).slice(0, 10);
      const aEnd = String(allocation.plannedEndDate).slice(0, 10);
      const tStart = String(task.plannedStartDate).slice(0, 10);
      const tEnd = String(task.plannedDueDate).slice(0, 10);
      if (!intervalsOverlap(aStart, aEnd, tStart, tEnd)) {
        throw new ValidationError(
          `ProjectAllocation dates (${aStart}..${aEnd}) do not cover task dates (${tStart}..${tEnd})`
        );
      }
    }

    const activeAssignmentKey = `${task.id}:${resource.id}`;
    const existingActive = await strapi.db.query(ASSIGNMENT_UID).findOne({
      where: { activeAssignmentKey },
    });
    if (existingActive) {
      throwConflict(ctx, 'Resource is already actively assigned to this task');
    }

    try {
      const created = await strapi.documents(ASSIGNMENT_UID).create({
        data: {
          company: company.id,
          task: task.id,
          resourceMembership: resource.id,
          projectAllocation: allocation.id,
          assignedByMembership: actorMembership.id,
          status: 'ACTIVE',
          isCurrentFocus: false,
          assignedAt: new Date().toISOString(),
          activeAssignmentKey,
          currentFocusKey: null,
        },
        populate: {
          task: { populate: { project: true } },
          resourceMembership: { populate: { user: true } },
          projectAllocation: true,
          assignedByMembership: { populate: { user: true } },
        },
      });

      ctx.status = 201;
      ctx.body = {
        data: sanitizeAssignment(created),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'Resource is already actively assigned to this task');
      }
      throw err;
    }
  },

  async remove(ctx: any) {
    const company = ctx.state.company;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(ASSIGNMENT_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { task: { populate: { project: { populate: { managers: true } } } } },
    });
    if (!existing) {
      throw new NotFoundError('Task assignment not found');
    }
    assertCanManageProject(ctx.state.membership, existing.task?.project);

    const updated = await strapi.documents(ASSIGNMENT_UID).update({
      documentId: existing.documentId,
      data: {
        status: 'REMOVED',
        activeAssignmentKey: null,
        isCurrentFocus: false,
        currentFocusKey: null,
      },
      populate: {
        task: { populate: { project: true } },
        resourceMembership: { populate: { user: true } },
        projectAllocation: true,
      },
    });

    ctx.body = {
      data: sanitizeAssignment(updated),
    };
  },

  async setFocus(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const assignment = await strapi.db.query(ASSIGNMENT_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        task: { populate: ['project'] },
        resourceMembership: true,
        projectAllocation: true,
      },
    });

    if (!assignment) {
      throw new NotFoundError('Task assignment not found');
    }

    if (Number(assignment.resourceMembership?.id) !== Number(actorMembership.id)) {
      throw new ForbiddenError('Only the assigned Resource can change their own Current Focus');
    }

    if (assignment.status !== 'ACTIVE') {
      throw new ValidationError('Only ACTIVE task assignments can be marked as Current Focus');
    }

    if (assignment.task?.status !== 'IN_PROGRESS') {
      throw new ValidationError('Task must be IN_PROGRESS to be marked as Current Focus');
    }

    const alloc = assignment.projectAllocation;
    if (!alloc || alloc.status !== 'ACTIVE') {
      throw new ValidationError('ProjectAllocation must be ACTIVE to set Current Focus');
    }

    const today = getAsiaKolkataDateString();
    const aStart = String(alloc.plannedStartDate).slice(0, 10);
    const aEnd = String(alloc.plannedEndDate).slice(0, 10);
    if (!intervalsOverlap(aStart, aEnd, today, today)) {
      throw new ValidationError('ProjectAllocation is not valid for the current date');
    }

    const projectId = Number(assignment.task.project.id);
    const focusKey = `${actorMembership.id}:${projectId}`;
    const now = new Date();

    await strapi.db.transaction(async ({ trx }: any) => {
      // Lock Resource membership row to serialize concurrent focus switches
      await trx('company_memberships').where({ id: actorMembership.id }).forUpdate();

      // Clear any existing Current Focus for this Resource in this Project
      await trx('task_assignments')
        .where({ current_focus_key: focusKey })
        .update({
          is_current_focus: false,
          current_focus_key: null,
          updated_at: now,
        });

      // Atomically set Current Focus on the target assignment
      await trx('task_assignments')
        .where({ id: assignment.id })
        .update({
          is_current_focus: true,
          current_focus_key: focusKey,
          focus_changed_at: now,
          updated_at: now,
        });

      await trx('task_assignments_focus_changed_by_membership_lnk')
        .where({ task_assignment_id: assignment.id })
        .del();
      await trx('task_assignments_focus_changed_by_membership_lnk').insert({
        task_assignment_id: assignment.id,
        company_membership_id: actorMembership.id,
      });
    });

    const updated = await strapi.db.query(ASSIGNMENT_UID).findOne({
      where: { id: assignment.id },
      populate: {
        task: { populate: ['project'] },
        resourceMembership: { populate: ['user'] },
        projectAllocation: true,
        focusChangedByMembership: { populate: ['user'] },
      },
    });

    ctx.body = {
      data: sanitizeAssignment(updated),
    };
  },

  async clearFocus(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const assignment = await strapi.db.query(ASSIGNMENT_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: ['resourceMembership'],
    });

    if (!assignment) {
      throw new NotFoundError('Task assignment not found');
    }

    if (Number(assignment.resourceMembership?.id) !== Number(actorMembership.id)) {
      throw new ForbiddenError('Only the assigned Resource can clear their own Current Focus');
    }

    const updated = await strapi.documents(ASSIGNMENT_UID).update({
      documentId: assignment.documentId,
      data: {
        isCurrentFocus: false,
        currentFocusKey: null,
        focusChangedAt: new Date().toISOString(),
        focusChangedByMembership: actorMembership.id,
      },
      populate: {
        task: { populate: { project: true } },
        resourceMembership: { populate: { user: true } },
        projectAllocation: true,
      },
    });

    ctx.body = {
      data: sanitizeAssignment(updated),
    };
  },

  async currentWork(ctx: any) {
    const company = ctx.state.company;
    const projectFilter =
      typeof ctx.query?.projectDocumentId === 'string' ? ctx.query.projectDocumentId.trim() : '';
    const resourceFilter =
      typeof ctx.query?.resourceDocumentId === 'string' ? ctx.query.resourceDocumentId.trim() : '';
    const taskStatusFilter =
      typeof ctx.query?.taskStatus === 'string' ? ctx.query.taskStatus.trim() : '';
    const focusOnly = String(ctx.query?.focusOnly ?? '').toLowerCase() === 'true';

    const allocWhere: Record<string, any> = {
      company: { id: company.id },
      status: { $in: ['ACTIVE', 'PLANNED', 'ON_HOLD'] },
    };
    if (projectFilter) allocWhere.project = { documentId: projectFilter };
    if (resourceFilter) allocWhere.resourceMembership = { documentId: resourceFilter };

    const [allocations, assignments] = await Promise.all([
      strapi.db.query(ALLOCATION_UID).findMany({
        where: allocWhere,
        populate: {
          resourceMembership: { populate: ['user'] },
          project: true,
        },
        orderBy: { plannedStartDate: 'asc' },
      }),
      strapi.db.query(ASSIGNMENT_UID).findMany({
        where: {
          company: { id: company.id },
          status: 'ACTIVE',
        },
        populate: {
          task: { populate: ['project'] },
          resourceMembership: { populate: ['user'] },
          projectAllocation: true,
        },
      }),
    ]);

    await pruneStaleFocusOnRead(strapi, assignments);

    const items = (allocations as any[])
      .map((alloc) => {
        const rId = Number(alloc.resourceMembership?.id);
        const pId = Number(alloc.project?.id);

        let matchingAssigns = (assignments as any[]).filter(
          (a) => Number(a.resourceMembership?.id) === rId && Number(a.task?.project?.id) === pId
        );

        if (taskStatusFilter) {
          matchingAssigns = matchingAssigns.filter((a) => a.task?.status === taskStatusFilter);
        }

        const currentFocusAssign = matchingAssigns.find((a) => Boolean(a.isCurrentFocus)) ?? null;
        if (focusOnly && !currentFocusAssign) {
          return null;
        }

        const otherAssigns = matchingAssigns.filter(
          (a) => !currentFocusAssign || Number(a.id) !== Number(currentFocusAssign.id)
        );

        const timestamps = matchingAssigns
          .map((a) => a.task?.updatedAt || a.focusChangedAt || a.assignedAt)
          .filter(Boolean)
          .sort();

        return {
          resource: sanitizeCompanyMembership(alloc.resourceMembership),
          project: alloc.project
            ? {
                documentId: alloc.project.documentId,
                name: alloc.project.name,
                projectKey: alloc.project.projectKey,
                status: alloc.project.status,
              }
            : null,
          responsibility: alloc.responsibility,
          allocationStatus: alloc.status,
          currentFocusTask: currentFocusAssign
            ? {
                assignmentDocumentId: currentFocusAssign.documentId,
                taskDocumentId: currentFocusAssign.task.documentId,
                title: currentFocusAssign.task.title,
                status: currentFocusAssign.task.status,
                plannedDueDate: currentFocusAssign.task.plannedDueDate ?? null,
                scheduleState: computeTaskScheduleState(
                  currentFocusAssign.task,
                  getAsiaKolkataDateString(new Date())
                ),
                scheduleStateLabel:
                  TASK_SCHEDULE_STATE_LABELS[
                    computeTaskScheduleState(
                      currentFocusAssign.task,
                      getAsiaKolkataDateString(new Date())
                    )
                  ],
                focusChangedAt: currentFocusAssign.focusChangedAt ?? null,
                updatedAt: currentFocusAssign.task.updatedAt ?? null,
              }
            : null,
          otherAssignedTasks: otherAssigns.map((a) => ({
            assignmentDocumentId: a.documentId,
            taskDocumentId: a.task.documentId,
            title: a.task.title,
            status: a.task.status,
            plannedDueDate: a.task.plannedDueDate ?? null,
            scheduleState: computeTaskScheduleState(a.task, getAsiaKolkataDateString(new Date())),
            scheduleStateLabel:
              TASK_SCHEDULE_STATE_LABELS[
                computeTaskScheduleState(a.task, getAsiaKolkataDateString(new Date()))
              ],
            updatedAt: a.task.updatedAt ?? null,
          })),
          lastActivityAt: timestamps.length > 0 ? timestamps[timestamps.length - 1] : null,
        };
      })
      .filter(Boolean);

    ctx.body = {
      data: items,
    };
  },
};
