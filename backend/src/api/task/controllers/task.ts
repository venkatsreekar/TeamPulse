import { errors } from '@strapi/utils';
import {
  ALL_APP_ROLE_NAMES,
  APP_ROLES,
  isAdmin,
  isAdminOrLead,
  isDeveloperOrTester,
  isTeamLead,
  requireActiveUser,
} from '../../../utils/roles';
import { sanitizeTask, type TaskActiveBlockerSummary } from '../../../utils/sanitize';
import { findUserByIdOrDocumentId, resolveActiveAssigneeId, USER_SAFE_POPULATE } from '../../../utils/users';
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

const TASK_UID = 'api::task.task';
const BLOCKER_UID = 'api::blocker.blocker';
const TASK_STATUSES = ['To Do', 'In Progress', 'Review', 'Completed'] as const;
const TASK_PRIORITIES = ['Low', 'Medium', 'High'] as const;
const CONTRIBUTOR_ASSIGNABLE_ROLES = [APP_ROLES.DEVELOPER, APP_ROLES.TESTER] as const;
const MAX_DURATION_MINUTES = 525600; // 365 days

function validateEstimatedDurationMinutes(value: unknown): number | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_DURATION_MINUTES) {
    throw new ValidationError(
      `estimatedDurationMinutes must be an integer between 1 and ${MAX_DURATION_MINUTES}`
    );
  }
  return parsed;
}

const TASK_POPULATE = {
  assignee: { populate: USER_SAFE_POPULATE },
  createdByUser: { populate: USER_SAFE_POPULATE },
};

/**
 * Fetches unresolved blockers linked to the given task documentIds.
 */
async function getTaskActiveBlockersMap(
  taskDocumentIds: string[]
): Promise<Map<string, TaskActiveBlockerSummary[]>> {
  const map = new Map<string, TaskActiveBlockerSummary[]>();
  const uniqueIds = Array.from(new Set(taskDocumentIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return map;
  }

  const blockers = await strapi.documents(BLOCKER_UID).findMany({
    filters: {
      status: { $ne: 'Resolved' },
      relatedTask: { documentId: { $in: uniqueIds } },
    },
    populate: {
      relatedTask: { fields: ['documentId'] },
    },
    sort: [{ createdAt: 'desc' }],
    limit: 500,
  });

  for (const blocker of blockers as any[]) {
    const taskDocId = blocker.relatedTask?.documentId;
    if (typeof taskDocId !== 'string' || taskDocId.length === 0) {
      continue;
    }
    const existing = map.get(taskDocId) ?? [];
    existing.push({
      documentId: blocker.documentId,
      title: blocker.title,
      severity: blocker.severity,
      status: blocker.status,
    });
    map.set(taskDocId, existing);
  }

  return map;
}

export default {
  async find(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const { page, pageSize } = parsePagination(ctx.query);

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';
    const priorityFilter = typeof ctx.query?.priority === 'string' ? ctx.query.priority.trim() : '';
    const assigneeFilter = ctx.query?.assignee;
    const search = typeof ctx.query?.q === 'string' ? ctx.query.q.trim() : '';

    const filters: Record<string, any> = {};

    if (statusFilter) {
      validateEnum(statusFilter, TASK_STATUSES, 'status');
      filters.status = statusFilter;
    }

    if (priorityFilter) {
      validateEnum(priorityFilter, TASK_PRIORITIES, 'priority');
      filters.priority = priorityFilter;
    }

    if (isDeveloperOrTester(currentUser)) {
      filters.assignee = { id: currentUser.id };
    } else if (assigneeFilter !== undefined && assigneeFilter !== '') {
      const targetUser = await findUserByIdOrDocumentId(strapi, String(assigneeFilter));
      if (!targetUser) {
        ctx.body = {
          data: [],
          meta: { pagination: { page, pageSize, pageCount: 1, total: 0 } },
        };
        return;
      }
      filters.assignee = { id: targetUser.id };
    }

    if (search) {
      filters.$or = [
        { title: { $containsi: search } },
        { description: { $containsi: search } },
      ];
    }

    const [tasks, total] = await Promise.all([
      strapi.documents(TASK_UID).findMany({
        filters,
        populate: TASK_POPULATE,
        sort: [{ createdAt: 'desc' }],
        limit: pageSize,
        start: (page - 1) * pageSize,
      }),
      strapi.documents(TASK_UID).count({ filters }),
    ]);

    const activeBlockersMap = await getTaskActiveBlockersMap(
      tasks.map((task: any) => task.documentId)
    );

    ctx.body = {
      data: tasks.map((task: any) =>
        sanitizeTask(task, {
          activeBlockers: activeBlockersMap.get(task.documentId) ?? [],
        })
      ),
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
    const currentUser = requireActiveUser(ctx);
    const documentId = ctx.params.documentId || ctx.params.id;

    const task = (await strapi.documents(TASK_UID).findOne({
      documentId,
      populate: TASK_POPULATE,
    })) as any;

    if (!task) {
      throw new NotFoundError('Task not found');
    }

    if (isDeveloperOrTester(currentUser) && Number(task.assignee?.id) !== Number(currentUser.id)) {
      throw new ForbiddenError('You can only view tasks assigned to you');
    }

    const activeBlockersMap = await getTaskActiveBlockersMap([task.documentId]);

    ctx.body = {
      data: sanitizeTask(task, {
        activeBlockers: activeBlockersMap.get(task.documentId) ?? [],
      }),
    };
  },

  async create(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    if (!isAdminOrLead(currentUser)) {
      throw new ForbiddenError('Only Admin or Team Lead can create tasks');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      [
        'title',
        'description',
        'status',
        'priority',
        'dueDate',
        'estimatedDurationMinutes',
        'assignee',
      ],
      'Invalid or unauthorized task fields'
    );

    const title = requireNonEmptyString(body.title, 'title', { minLength: 2, maxLength: 200 });
    const description = requireNonEmptyString(body.description, 'description', { minLength: 1 });
    const status =
      body.status !== undefined ? validateEnum(body.status, TASK_STATUSES, 'status') : 'To Do';
    const priority =
      body.priority !== undefined
        ? validateEnum(body.priority, TASK_PRIORITIES, 'priority')
        : 'Medium';
    const dueDate = validateOptionalDate(body.dueDate, 'dueDate');
    const estimatedDurationMinutes = validateEstimatedDurationMinutes(body.estimatedDurationMinutes);
    const allowedRoles = isTeamLead(currentUser)
      ? CONTRIBUTOR_ASSIGNABLE_ROLES
      : ALL_APP_ROLE_NAMES;
    const assigneeId = await resolveActiveAssigneeId(
      strapi,
      body.assignee,
      'assignee',
      allowedRoles
    );

    const created = await strapi.documents(TASK_UID).create({
      data: {
        title,
        description,
        status,
        priority,
        dueDate: dueDate ?? null,
        estimatedDurationMinutes: estimatedDurationMinutes ?? null,
        assignee: assigneeId,
        createdByUser: currentUser.id,
      },
      populate: TASK_POPULATE,
    });

    ctx.status = 201;
    ctx.body = {
      data: sanitizeTask(created, { activeBlockers: [] }),
    };
  },

  async update(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const documentId = ctx.params.documentId || ctx.params.id;

    const existing = (await strapi.documents(TASK_UID).findOne({
      documentId,
      populate: TASK_POPULATE,
    })) as any;

    if (!existing) {
      throw new NotFoundError('Task not found');
    }

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    const updateData: Record<string, any> = {};
    const isAssignedToCurrentUser = Number(existing.assignee?.id) === Number(currentUser.id);
    const isAssigneeProgressOnly =
      isDeveloperOrTester(currentUser) || (isTeamLead(currentUser) && isAssignedToCurrentUser);

    if (isAssigneeProgressOnly) {
      if (!isAssignedToCurrentUser) {
        throw new ForbiddenError('You can only update tasks assigned to you');
      }

      assertOnlyAllowedKeys(
        body,
        ['status', 'assigneeNote'],
        'You can only update status and assigneeNote on tasks assigned to you'
      );

      if (body.status !== undefined) {
        updateData.status = validateEnum(body.status, TASK_STATUSES, 'status');
      }
      if (body.assigneeNote !== undefined) {
        const note = optionalNullableString(body.assigneeNote, 'assigneeNote', { maxLength: 2000 });
        updateData.assigneeNote = note ?? null;
        updateData.assigneeNoteUpdatedAt = note ? new Date().toISOString() : null;
      }
    } else if (isAdmin(currentUser) || isTeamLead(currentUser)) {
      if (isTeamLead(currentUser)) {
        const existingAssigneeRole = existing.assignee?.role?.name ?? '';
        if (
          !CONTRIBUTOR_ASSIGNABLE_ROLES.includes(
            existingAssigneeRole as (typeof CONTRIBUTOR_ASSIGNABLE_ROLES)[number]
          )
        ) {
          throw new ForbiddenError(
            'Team Leads can only edit tasks assigned to Developers and Testers'
          );
        }
      }

      const allowedManagerKeys =
        isAdmin(currentUser) && isAssignedToCurrentUser
          ? [
              'title',
              'description',
              'status',
              'priority',
              'dueDate',
              'estimatedDurationMinutes',
              'assignee',
              'assigneeNote',
            ]
          : [
              'title',
              'description',
              'status',
              'priority',
              'dueDate',
              'estimatedDurationMinutes',
              'assignee',
            ];

      assertOnlyAllowedKeys(body, allowedManagerKeys, 'Invalid or immutable task fields');

      if (body.title !== undefined) {
        updateData.title = requireNonEmptyString(body.title, 'title', {
          minLength: 2,
          maxLength: 200,
        });
      }
      if (body.description !== undefined) {
        updateData.description = requireNonEmptyString(body.description, 'description', {
          minLength: 1,
        });
      }
      if (body.status !== undefined) {
        updateData.status = validateEnum(body.status, TASK_STATUSES, 'status');
      }
      if (body.priority !== undefined) {
        updateData.priority = validateEnum(body.priority, TASK_PRIORITIES, 'priority');
      }
      if (body.dueDate !== undefined) {
        updateData.dueDate = validateOptionalDate(body.dueDate, 'dueDate');
      }
      if (body.estimatedDurationMinutes !== undefined) {
        updateData.estimatedDurationMinutes = validateEstimatedDurationMinutes(
          body.estimatedDurationMinutes
        );
      }
      if (body.assignee !== undefined) {
        const allowedRoles = isTeamLead(currentUser)
          ? CONTRIBUTOR_ASSIGNABLE_ROLES
          : ALL_APP_ROLE_NAMES;
        updateData.assignee = await resolveActiveAssigneeId(
          strapi,
          body.assignee,
          'assignee',
          allowedRoles
        );
      }
      if (body.assigneeNote !== undefined) {
        const note = optionalNullableString(body.assigneeNote, 'assigneeNote', { maxLength: 2000 });
        updateData.assigneeNote = note ?? null;
        updateData.assigneeNoteUpdatedAt = note ? new Date().toISOString() : null;
      }
    } else {
      throw new ForbiddenError('Insufficient permissions');
    }

    const updated = await strapi.documents(TASK_UID).update({
      documentId,
      data: updateData,
      populate: TASK_POPULATE,
    });

    if (!updated) {
      throw new NotFoundError('Task not found');
    }

    const activeBlockersMap = await getTaskActiveBlockersMap([updated.documentId]);

    ctx.body = {
      data: sanitizeTask(updated, {
        activeBlockers: activeBlockersMap.get(updated.documentId) ?? [],
      }),
    };
  },
};
