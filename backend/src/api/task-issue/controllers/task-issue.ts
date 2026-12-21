import { errors } from '@strapi/utils';
import {
  assertCanManageProject,
  hasManagerAuthority,
  isManagerPortalMembership,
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

const ISSUE_UID = 'api::task-issue.task-issue';
const COMMENT_UID = 'api::task-issue-comment.task-issue-comment';
const NOTIF_UID = 'api::issue-notification.issue-notification';
const TASK_UID = 'api::project-task.project-task';
const ASSIGNMENT_UID = 'api::task-assignment.task-assignment';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';

const ISSUE_CATEGORIES = [
  'TECHNICAL',
  'REQUIREMENT',
  'DEPENDENCY',
  'ENVIRONMENT',
  'DEADLINE_RISK',
  'OTHER',
] as const;
const ISSUE_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const ISSUE_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;

function sanitizeComment(c: any) {
  if (!c || typeof c !== 'object') return null;
  return {
    documentId: c.documentId ?? null,
    body: String(c.body ?? ''),
    isStatusEvent: Boolean(c.isStatusEvent),
    previousStatus: c.previousStatus ?? null,
    nextStatus: c.nextStatus ?? null,
    author: c.authorMembership ? sanitizeCompanyMembership(c.authorMembership) : null,
    createdAt: c.createdAt ?? null,
  };
}

function sanitizeIssue(issue: any, includeComments = false) {
  if (!issue || typeof issue !== 'object') return null;
  const comments = Array.isArray(issue.comments)
    ? [...issue.comments]
        .sort((a: any, b: any) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
        .map(sanitizeComment)
    : [];

  return {
    documentId: issue.documentId ?? null,
    title: String(issue.title ?? ''),
    description: String(issue.description ?? ''),
    category: String(issue.category ?? 'TECHNICAL'),
    severity: String(issue.severity ?? 'MEDIUM'),
    status: String(issue.status ?? 'OPEN'),
    resolutionSummary: issue.resolutionSummary ?? null,
    acknowledgedAt: issue.acknowledgedAt ?? null,
    resolvedAt: issue.resolvedAt ?? null,
    project: issue.project
      ? {
          documentId: issue.project.documentId,
          name: issue.project.name,
          projectKey: issue.project.projectKey,
          status: issue.project.status,
          managers: Array.isArray(issue.project.managers)
            ? issue.project.managers.map((m: any) => ({
                documentId: m.documentId,
                displayName: m.displayName,
                membershipType: m.membershipType,
              }))
            : undefined,
        }
      : null,
    task: issue.task
      ? {
          documentId: issue.task.documentId,
          title: issue.task.title,
          status: issue.task.status,
          plannedDueDate: issue.task.plannedDueDate ?? null,
        }
      : null,
    reportedBy: issue.reportedByMembership ? sanitizeCompanyMembership(issue.reportedByMembership) : null,
    assignedTo: issue.assignedToMembership ? sanitizeCompanyMembership(issue.assignedToMembership) : null,
    resolvedBy: issue.resolvedByMembership ? sanitizeCompanyMembership(issue.resolvedByMembership) : null,
    commentsCount: comments.length,
    ...(includeComments ? { comments } : {}),
    createdAt: issue.createdAt ?? null,
    updatedAt: issue.updatedAt ?? null,
  };
}

async function resolveDefaultResponsibleManager(companyId: number, project: any): Promise<any | null> {
  const projectManagers = Array.isArray(project?.managers)
    ? project.managers.filter((m: any) => m?.status === 'ACTIVE' && m?.membershipType === 'MANAGER')
    : [];
  if (projectManagers.length === 1) {
    return projectManagers[0];
  }
  if (projectManagers.length > 1) {
    return projectManagers[0];
  }
  const anyActiveProjMgr = Array.isArray(project?.managers)
    ? project.managers.find((m: any) => m?.status === 'ACTIVE')
    : null;
  if (anyActiveProjMgr) return anyActiveProjMgr;

  // Fallback to Primary Owner of the company
  return strapi.db.query(MEMBERSHIP_UID).findOne({
    where: {
      company: { id: companyId },
      membershipType: 'PRIMARY_OWNER',
      status: 'ACTIVE',
    },
    populate: ['user'],
  });
}

async function createNotification(
  companyId: number,
  recipientMembershipId: number | null | undefined,
  issueId: number,
  eventType: 'ISSUE_REPORTED' | 'ISSUE_ASSIGNED' | 'ISSUE_COMMENTED' | 'ISSUE_STATUS_CHANGED',
  message: string
) {
  if (!recipientMembershipId) return;
  await strapi.documents(NOTIF_UID).create({
    data: {
      company: companyId,
      recipientMembership: recipientMembershipId,
      issue: issueId,
      eventType,
      message: message.slice(0, 300),
      isRead: false,
    },
  });
}

function sendForbidden(ctx: any, message: string) {
  ctx.status = 403;
  ctx.body = {
    error: {
      status: 403,
      name: 'ForbiddenError',
      message,
    },
  };
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const isMgr = isManagerPortalMembership(actorMembership.membershipType);
    const { page, pageSize } = parsePagination(ctx.query);

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (typeof ctx.query?.status === 'string' && ctx.query.status.trim()) {
      where.status = validateEnum(ctx.query.status.trim(), ISSUE_STATUSES, 'status');
    }
    if (typeof ctx.query?.severity === 'string' && ctx.query.severity.trim()) {
      where.severity = validateEnum(ctx.query.severity.trim(), ISSUE_SEVERITIES, 'severity');
    }
    if (typeof ctx.query?.projectDocumentId === 'string' && ctx.query.projectDocumentId.trim()) {
      where.project = { documentId: ctx.query.projectDocumentId.trim(), company: { id: company.id } };
    }
    if (typeof ctx.query?.taskDocumentId === 'string' && ctx.query.taskDocumentId.trim()) {
      where.task = { documentId: ctx.query.taskDocumentId.trim(), company: { id: company.id } };
    }
    if (typeof ctx.query?.assignedToDocumentId === 'string' && ctx.query.assignedToDocumentId.trim()) {
      where.assignedToMembership = { documentId: ctx.query.assignedToDocumentId.trim(), company: { id: company.id } };
    }

    const rows = await strapi.db.query(ISSUE_UID).findMany({
      where,
      populate: {
        project: { populate: { managers: true } },
        task: true,
        reportedByMembership: { populate: { user: true } },
        assignedToMembership: { populate: { user: true } },
        resolvedByMembership: { populate: { user: true } },
        comments: true,
      },
      orderBy: [{ updatedAt: 'desc' }],
    });

    let visibleRows = rows as any[];
    if (!isMgr) {
      // Resource sees issues they reported OR issues on tasks actively assigned to them
      const myAssigns = await strapi.db.query(ASSIGNMENT_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          status: 'ACTIVE',
        },
        populate: { task: true },
      });
      const myTaskIds = new Set((myAssigns as any[]).map((a) => Number(a.task?.id)).filter(Boolean));
      visibleRows = visibleRows.filter(
        (iss) =>
          Number(iss.reportedByMembership?.id) === Number(actorMembership.id) ||
          myTaskIds.has(Number(iss.task?.id))
      );
    }

    const total = visibleRows.length;
    const start = (page - 1) * pageSize;

    ctx.body = {
      data: visibleRows.slice(start, start + pageSize).map((r) => sanitizeIssue(r, false)),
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
    const isMgr = isManagerPortalMembership(actorMembership.membershipType);
    const documentId = String(ctx.params.documentId || '').trim();

    const issue = await strapi.db.query(ISSUE_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        project: { populate: { managers: true } },
        task: true,
        reportedByMembership: { populate: { user: true } },
        assignedToMembership: { populate: { user: true } },
        resolvedByMembership: { populate: { user: true } },
        comments: {
          populate: {
            authorMembership: { populate: { user: true } },
          },
        },
      },
    });

    if (!issue) {
      throw new NotFoundError('Task issue not found');
    }

    if (!isMgr && Number(issue.reportedByMembership?.id) !== Number(actorMembership.id)) {
      const assign = await strapi.db.query(ASSIGNMENT_UID).findOne({
        where: {
          company: { id: company.id },
          task: { id: issue.task?.id },
          resourceMembership: { id: actorMembership.id },
          status: 'ACTIVE',
        },
      });
      if (!assign) {
        return sendForbidden(ctx, 'You can only view issues for tasks assigned to you');
      }
    }

    ctx.body = {
      data: sanitizeIssue(issue, true),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const isMgr = isManagerPortalMembership(actorMembership.membershipType);
    const body = unwrapBodyData(ctx);

    assertOnlyAllowedKeys(
      body,
      ['taskDocumentId', 'title', 'description', 'category', 'severity', 'assignedToDocumentId'],
      'Invalid fields for task issue'
    );

    const taskDocId = requireNonEmptyString(body.taskDocumentId, 'taskDocumentId');
    const title = requireNonEmptyString(body.title, 'title', { minLength: 3, maxLength: 150 });
    const description = requireNonEmptyString(body.description, 'description', { minLength: 3, maxLength: 4000 });
    const category =
      body.category !== undefined ? validateEnum(body.category, ISSUE_CATEGORIES, 'category') : 'TECHNICAL';
    const severity =
      body.severity !== undefined ? validateEnum(body.severity, ISSUE_SEVERITIES, 'severity') : 'MEDIUM';

    const task = await strapi.db.query(TASK_UID).findOne({
      where: { documentId: taskDocId, company: { id: company.id } },
      populate: {
        project: {
          populate: { managers: { populate: { user: true } } },
        },
      },
    });
    if (!task || !task.project) {
      throw new NotFoundError('Task not found in your company');
    }

    if (!isMgr) {
      // Resource can report issues ONLY against their actively assigned tasks
      const activeAssign = await strapi.db.query(ASSIGNMENT_UID).findOne({
        where: {
          company: { id: company.id },
          task: { id: task.id },
          resourceMembership: { id: actorMembership.id },
          status: 'ACTIVE',
        },
      });
      if (!activeAssign) {
        return sendForbidden(ctx, 'You can only report issues against tasks assigned to you');
      }
    } else if (!hasManagerAuthority(actorMembership, task.project)) {
      return sendForbidden(ctx, 'You can only report issues on projects you manage');
    }

    // Resolve responsible Manager (selected Manager on project, or fallback to Primary Owner)
    let assignedManager: any = null;
    if (body.assignedToDocumentId) {
      const targetDocId = String(body.assignedToDocumentId).trim();
      const candidate = await strapi.db.query(MEMBERSHIP_UID).findOne({
        where: { documentId: targetDocId, company: { id: company.id }, status: 'ACTIVE' },
        populate: ['user'],
      });
      if (!candidate) {
        throw new NotFoundError('Selected responsible manager not found in your company');
      }
      const isOwner = candidate.membershipType === 'PRIMARY_OWNER';
      const isProjMgr =
        Array.isArray(task.project.managers) &&
        task.project.managers.some((m: any) => Number(m?.id) === Number(candidate.id));
      if (!isOwner && !isProjMgr) {
        throw new ValidationError(
          'Responsible manager must be assigned to this project or be the Primary Owner'
        );
      }
      assignedManager = candidate;
    } else {
      assignedManager = await resolveDefaultResponsibleManager(Number(company.id), task.project);
    }

    const created = await strapi.documents(ISSUE_UID).create({
      data: {
        company: company.id,
        project: task.project.id,
        task: task.id,
        reportedByMembership: actorMembership.id,
        assignedToMembership: assignedManager?.id ?? null,
        title,
        description,
        category,
        severity,
        status: 'OPEN',
      },
    });

    // Record initial status-event comment for full history
    await strapi.documents(COMMENT_UID).create({
      data: {
        company: company.id,
        issue: created.id,
        authorMembership: actorMembership.id,
        body: `Issue reported (${severity} / ${category}): ${title}`,
        isStatusEvent: true,
        previousStatus: null,
        nextStatus: 'OPEN',
      },
    });

    // Create in-app notification for the responsible Manager (if not self-reported)
    if (assignedManager && Number(assignedManager.id) !== Number(actorMembership.id)) {
      await createNotification(
        Number(company.id),
        Number(assignedManager.id),
        Number(created.id),
        'ISSUE_REPORTED',
        `${actorMembership.displayName} reported ${severity} issue "${title}" on ${task.project.projectKey} / ${task.title}`
      );
    }

    const full = await strapi.db.query(ISSUE_UID).findOne({
      where: { id: created.id },
      populate: {
        project: { populate: { managers: true } },
        task: true,
        reportedByMembership: { populate: { user: true } },
        assignedToMembership: { populate: { user: true } },
        resolvedByMembership: { populate: { user: true } },
        comments: { populate: { authorMembership: { populate: { user: true } } } },
      },
    });

    ctx.status = 201;
    ctx.body = {
      data: sanitizeIssue(full, true),
    };
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(ISSUE_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        project: { populate: { managers: true } },
        task: true,
        assignedToMembership: true,
        reportedByMembership: true,
      },
    });

    if (!existing) {
      throw new NotFoundError('Task issue not found');
    }

    try {
      assertCanManageProject(actorMembership, existing.project);
    } catch (err: any) {
      return sendForbidden(ctx, err?.message || 'You can only manage issues for projects you manage');
    }

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    assertOnlyAllowedKeys(
      body,
      ['status', 'severity', 'category', 'assignedToDocumentId', 'resolutionSummary', 'note'],
      'Invalid fields for task issue update'
    );

    const updateData: Record<string, any> = {};
    const prevStatus = String(existing.status ?? 'OPEN');
    let nextStatus = prevStatus;

    if (body.status !== undefined) {
      nextStatus = validateEnum(body.status, ISSUE_STATUSES, 'status');
      updateData.status = nextStatus;

      if (nextStatus === 'ACKNOWLEDGED' && !existing.acknowledgedAt) {
        updateData.acknowledgedAt = new Date().toISOString();
      }
      if (nextStatus === 'RESOLVED') {
        const resSummary =
          optionalNullableString(body.resolutionSummary, 'resolutionSummary', { maxLength: 4000 }) ??
          existing.resolutionSummary;
        if (!resSummary) {
          throw new ValidationError('resolutionSummary is required when marking an issue as RESOLVED');
        }
        updateData.resolutionSummary = resSummary;
        updateData.resolvedAt = new Date().toISOString();
        updateData.resolvedByMembership = actorMembership.id;
      }
    }

    if (body.resolutionSummary !== undefined && body.status !== 'RESOLVED') {
      updateData.resolutionSummary =
        optionalNullableString(body.resolutionSummary, 'resolutionSummary', { maxLength: 4000 }) ?? null;
    }
    if (body.severity !== undefined) {
      updateData.severity = validateEnum(body.severity, ISSUE_SEVERITIES, 'severity');
    }
    if (body.category !== undefined) {
      updateData.category = validateEnum(body.category, ISSUE_CATEGORIES, 'category');
    }

    let reassignedTo: any = null;
    if (body.assignedToDocumentId !== undefined && body.assignedToDocumentId !== null && body.assignedToDocumentId !== '') {
      const targetDocId = String(body.assignedToDocumentId).trim();
      const candidate = await strapi.db.query(MEMBERSHIP_UID).findOne({
        where: { documentId: targetDocId, company: { id: company.id }, status: 'ACTIVE' },
      });
      if (!candidate) {
        throw new NotFoundError('Selected responsible manager not found in your company');
      }
      const isOwner = candidate.membershipType === 'PRIMARY_OWNER';
      const isProjMgr =
        Array.isArray(existing.project?.managers) &&
        existing.project.managers.some((m: any) => Number(m?.id) === Number(candidate.id));
      if (!isOwner && !isProjMgr) {
        throw new ValidationError(
          'Responsible manager must be assigned to this project or be the Primary Owner'
        );
      }
      updateData.assignedToMembership = candidate.id;
      if (Number(candidate.id) !== Number(existing.assignedToMembership?.id)) {
        reassignedTo = candidate;
      }
    }

    await strapi.documents(ISSUE_UID).update({
      documentId: existing.documentId,
      data: updateData,
    });

    // Preserve status-transition audit trail (task status remains completely independent!)
    if (nextStatus !== prevStatus) {
      const noteText = optionalNullableString(body.note, 'note', { maxLength: 2000 });
      const bodyText =
        nextStatus === 'RESOLVED'
          ? `Status changed from ${prevStatus} to ${nextStatus}. Resolution: ${updateData.resolutionSummary}`
          : `Status changed from ${prevStatus} to ${nextStatus}${noteText ? `. ${noteText}` : ''}`;

      await strapi.documents(COMMENT_UID).create({
        data: {
          company: company.id,
          issue: existing.id,
          authorMembership: actorMembership.id,
          body: bodyText,
          isStatusEvent: true,
          previousStatus: prevStatus,
          nextStatus,
        },
      });
    }

    if (reassignedTo && Number(reassignedTo.id) !== Number(actorMembership.id)) {
      await createNotification(
        Number(company.id),
        Number(reassignedTo.id),
        Number(existing.id),
        'ISSUE_ASSIGNED',
        `${actorMembership.displayName} assigned issue "${existing.title}" to you`
      );
    }

    const full = await strapi.db.query(ISSUE_UID).findOne({
      where: { id: existing.id },
      populate: {
        project: { populate: { managers: true } },
        task: true,
        reportedByMembership: { populate: { user: true } },
        assignedToMembership: { populate: { user: true } },
        resolvedByMembership: { populate: { user: true } },
        comments: { populate: { authorMembership: { populate: { user: true } } } },
      },
    });

    ctx.body = {
      data: sanitizeIssue(full, true),
    };
  },

  async addComment(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const isMgr = isManagerPortalMembership(actorMembership.membershipType);
    const documentId = String(ctx.params.documentId || '').trim();

    const issue = await strapi.db.query(ISSUE_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        project: { populate: { managers: true } },
        task: true,
        reportedByMembership: true,
        assignedToMembership: true,
      },
    });

    if (!issue) {
      throw new NotFoundError('Task issue not found');
    }

    if (!isMgr) {
      const isReporter = Number(issue.reportedByMembership?.id) === Number(actorMembership.id);
      if (!isReporter) {
        const assign = await strapi.db.query(ASSIGNMENT_UID).findOne({
          where: {
            company: { id: company.id },
            task: { id: issue.task?.id },
            resourceMembership: { id: actorMembership.id },
            status: 'ACTIVE',
          },
        });
        if (!assign) {
          return sendForbidden(ctx, 'You can only comment on issues for tasks assigned to you');
        }
      }
    } else if (!hasManagerAuthority(actorMembership, issue.project)) {
      return sendForbidden(ctx, 'You can only respond to issues on projects you manage');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(body, ['body'], 'Only body is allowed');
    const text = requireNonEmptyString(body.body, 'body', { minLength: 1, maxLength: 4000 });

    const created = await strapi.documents(COMMENT_UID).create({
      data: {
        company: company.id,
        issue: issue.id,
        authorMembership: actorMembership.id,
        body: text,
        isStatusEvent: false,
      },
    });

    // Notify responsible Manager if someone else commented
    if (
      issue.assignedToMembership?.id &&
      Number(issue.assignedToMembership.id) !== Number(actorMembership.id)
    ) {
      await createNotification(
        Number(company.id),
        Number(issue.assignedToMembership.id),
        Number(issue.id),
        'ISSUE_COMMENTED',
        `${actorMembership.displayName} commented on issue "${issue.title}"`
      );
    }

    const full = await strapi.db.query(COMMENT_UID).findOne({
      where: { id: created.id },
      populate: { authorMembership: { populate: { user: true } } },
    });

    ctx.status = 201;
    ctx.body = {
      data: sanitizeComment(full),
    };
  },
};
