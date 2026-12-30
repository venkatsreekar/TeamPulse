import { errors } from '@strapi/utils';
import {
  isManagerPortalMembership,
  sanitizeCompanyMembership,
} from '../../../utils/tenancy';
import {
  assertOnlyAllowedKeys,
  parsePagination,
  requireNonEmptyString,
  unwrapBodyData,
  validateEnum,
} from '../../../utils/validation';

const { NotFoundError, ValidationError } = errors;

const PROJECT_ISSUE_UID = 'api::project-issue.project-issue';
const COMMENT_UID = 'api::project-issue-comment.project-issue-comment';
const NOTIFICATION_UID = 'api::issue-notification.issue-notification';
const PROJECT_UID = 'api::project.project';
const ALLOCATION_UID = 'api::project-allocation.project-allocation';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';

export const PROJECT_ISSUE_CATEGORIES = [
  'TECHNICAL',
  'MISSING_INFO',
  'ACCESS',
  'EXTERNAL_DEPENDENCY',
  'REQUIREMENT_CLARIFICATION',
  'OTHER',
] as const;

export const PROJECT_ISSUE_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export const PROJECT_ISSUE_STATUSES = [
  'OPEN',
  'ACKNOWLEDGED',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
] as const;

function sanitizeComment(c: any) {
  return {
    documentId: c.documentId,
    body: c.body,
    isStatusEvent: Boolean(c.isStatusEvent),
    previousStatus: c.previousStatus ?? null,
    nextStatus: c.nextStatus ?? null,
    author: c.authorMembership ? sanitizeCompanyMembership(c.authorMembership) : null,
    createdAt: c.createdAt ?? null,
  };
}

function sanitizeIssue(issue: any, includeComments = false) {
  const comments = Array.isArray(issue.comments) ? issue.comments : [];
  return {
    documentId: issue.documentId,
    title: issue.title,
    description: issue.description,
    category: issue.category,
    severity: issue.severity,
    status: issue.status,
    resolutionSummary: issue.resolutionSummary ?? null,
    acknowledgedAt: issue.acknowledgedAt ?? null,
    resolvedAt: issue.resolvedAt ?? null,
    project: issue.project
      ? {
          documentId: issue.project.documentId,
          name: issue.project.name,
          projectKey: issue.project.projectKey,
          status: issue.project.status,
        }
      : null,
    reportedBy: issue.reportedByMembership
      ? sanitizeCompanyMembership(issue.reportedByMembership)
      : null,
    assignedTo: issue.assignedToMembership
      ? sanitizeCompanyMembership(issue.assignedToMembership)
      : null,
    resolvedBy: issue.resolvedByMembership
      ? sanitizeCompanyMembership(issue.resolvedByMembership)
      : null,
    commentsCount: comments.length,
    latestCommentAt:
      comments.length > 0
        ? comments
            .map((c: any) => c.createdAt)
            .filter(Boolean)
            .sort()
            .at(-1) ?? null
        : null,
    ...(includeComments
      ? {
          comments: [...comments]
            .sort((a: any, b: any) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
            .map(sanitizeComment),
        }
      : {}),
    createdAt: issue.createdAt ?? null,
    updatedAt: issue.updatedAt ?? null,
  };
}

async function resolveActiveManager(companyId: number) {
  const manager = await strapi.db.query(MEMBERSHIP_UID).findOne({
    where: {
      company: { id: companyId },
      membershipType: 'MANAGER',
      status: 'ACTIVE',
    },
    populate: ['user'],
  });
  if (manager) return manager;
  // Temporary pre-migration compatibility for legacy PRIMARY_OWNER rows
  return strapi.db.query(MEMBERSHIP_UID).findOne({
    where: {
      company: { id: companyId },
      membershipType: 'PRIMARY_OWNER',
      status: 'ACTIVE',
    },
    populate: ['user'],
  });
}

function sendForbidden(ctx: any, message: string) {
  ctx.status = 403;
  ctx.body = {
    data: null,
    error: { status: 403, name: 'ForbiddenError', message, details: {} },
  };
}

const ISSUE_POPULATE = {
  project: true,
  reportedByMembership: { populate: { user: true } },
  assignedToMembership: { populate: { user: true } },
  resolvedByMembership: { populate: { user: true } },
  comments: { populate: { authorMembership: { populate: { user: true } } } },
} as const;

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const { page, pageSize } = parsePagination(ctx.query);

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      where.reportedByMembership = { id: actorMembership.id };
    }

    const projectFilter = typeof ctx.query?.projectDocumentId === 'string' ? ctx.query.projectDocumentId.trim() : '';
    if (projectFilter) {
      const project = await strapi.db.query(PROJECT_UID).findOne({
        where: { documentId: projectFilter, company: { id: company.id } },
      });
      if (!project) {
        ctx.body = {
          data: [],
          meta: { pagination: { page, pageSize, pageCount: 1, total: 0 } },
        };
        return;
      }
      where.project = { id: project.id };
    }

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim().toUpperCase() : '';
    if (statusFilter) {
      where.status = validateEnum(statusFilter, PROJECT_ISSUE_STATUSES, 'status');
    }

    const severityFilter = typeof ctx.query?.severity === 'string' ? ctx.query.severity.trim().toUpperCase() : '';
    if (severityFilter) {
      where.severity = validateEnum(severityFilter, PROJECT_ISSUE_SEVERITIES, 'severity');
    }

    const categoryFilter = typeof ctx.query?.category === 'string' ? ctx.query.category.trim().toUpperCase() : '';
    if (categoryFilter) {
      where.category = validateEnum(categoryFilter, PROJECT_ISSUE_CATEGORIES, 'category');
    }

    const [rows, total] = await Promise.all([
      strapi.db.query(PROJECT_ISSUE_UID).findMany({
        where,
        populate: ISSUE_POPULATE,
        orderBy: [{ updatedAt: 'desc' }],
        offset: (page - 1) * pageSize,
        limit: pageSize,
      }),
      strapi.db.query(PROJECT_ISSUE_UID).count({ where }),
    ]);

    ctx.body = {
      data: (rows as any[]).map((r) => sanitizeIssue(r, false)),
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

    const issue = await strapi.db.query(PROJECT_ISSUE_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: ISSUE_POPULATE,
    });

    if (!issue) {
      throw new NotFoundError('Project issue not found');
    }

    if (
      !isManagerPortalMembership(actorMembership.membershipType) &&
      Number(issue.reportedByMembership?.id) !== Number(actorMembership.id)
    ) {
      sendForbidden(ctx, 'You can only view issues you reported');
      return;
    }

    ctx.body = { data: sanitizeIssue(issue, true) };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;

    // Only Resources can create Project Issues
    if (actorMembership.membershipType !== 'RESOURCE') {
      sendForbidden(ctx, 'Only Resources can report Project Issues');
      return;
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['projectDocumentId', 'title', 'description', 'category', 'severity'],
      'Invalid fields for creating a project issue'
    );

    const projectDocumentId = requireNonEmptyString(body.projectDocumentId, 'projectDocumentId');
    const title = requireNonEmptyString(body.title, 'title', { minLength: 3, maxLength: 150 });
    const description = requireNonEmptyString(body.description, 'description', { minLength: 3, maxLength: 4000 });
    const category = body.category
      ? validateEnum(String(body.category).toUpperCase(), PROJECT_ISSUE_CATEGORIES, 'category')
      : 'TECHNICAL';
    const severity = body.severity
      ? validateEnum(String(body.severity).toUpperCase(), PROJECT_ISSUE_SEVERITIES, 'severity')
      : 'MEDIUM';

    const project = await strapi.db.query(PROJECT_UID).findOne({
      where: { documentId: projectDocumentId, company: { id: company.id } },
    });
    if (!project) {
      throw new NotFoundError('Project not found in your company');
    }

    // Must have an ACTIVE ProjectAllocation on this project
    const activeAlloc = await strapi.db.query(ALLOCATION_UID).findOne({
      where: {
        company: { id: company.id },
        project: { id: project.id },
        resourceMembership: { id: actorMembership.id },
        status: 'ACTIVE',
      },
    });
    if (!activeAlloc) {
      sendForbidden(ctx, 'You can only report issues on projects actively assigned to you');
      return;
    }

    const activeManager = await resolveActiveManager(Number(company.id));
    if (!activeManager) {
      throw new ValidationError('No active Manager found for your workspace');
    }

    const created = await strapi.documents(PROJECT_ISSUE_UID).create({
      data: {
        company: company.id,
        project: project.id,
        reportedByMembership: actorMembership.id,
        assignedToMembership: activeManager.id,
        title,
        description,
        category,
        severity,
        status: 'OPEN',
      },
      populate: ISSUE_POPULATE,
    });

    await strapi.documents(COMMENT_UID).create({
      data: {
        company: company.id,
        projectIssue: (created as any).id,
        authorMembership: actorMembership.id,
        body: `Issue reported (${severity} • ${category}).`,
        isStatusEvent: true,
        previousStatus: null,
        nextStatus: 'OPEN',
      },
    });

    await strapi.documents(NOTIFICATION_UID).create({
      data: {
        company: company.id,
        recipientMembership: activeManager.id,
        projectIssue: (created as any).id,
        eventType: 'ISSUE_REPORTED',
        message: `${actorMembership.displayName} reported "${title}" on ${project.projectKey}.`,
        isRead: false,
      },
    });

    const refreshed = await strapi.db.query(PROJECT_ISSUE_UID).findOne({
      where: { documentId: created.documentId, company: { id: company.id } },
      populate: ISSUE_POPULATE,
    });

    ctx.status = 201;
    ctx.body = { data: sanitizeIssue(refreshed, true) };
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      sendForbidden(ctx, 'Only the Manager can update Project Issue status');
      return;
    }

    const existing = await strapi.db.query(PROJECT_ISSUE_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: ISSUE_POPULATE,
    });
    if (!existing) {
      throw new NotFoundError('Project issue not found');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['status', 'resolutionSummary'],
      'Only status and resolutionSummary can be updated'
    );

    const nextStatus = validateEnum(
      String(body.status ?? existing.status).toUpperCase(),
      PROJECT_ISSUE_STATUSES,
      'status'
    );
    const prevStatus = String(existing.status);

    const updateData: Record<string, any> = { status: nextStatus };

    if (nextStatus === 'ACKNOWLEDGED' && !existing.acknowledgedAt) {
      updateData.acknowledgedAt = new Date().toISOString();
    }

    if (nextStatus === 'RESOLVED') {
      const summary = typeof body.resolutionSummary === 'string' ? body.resolutionSummary.trim() : '';
      if (summary.length < 3) {
        throw new ValidationError('A meaningful resolutionSummary is required when resolving an issue');
      }
      updateData.resolutionSummary = summary;
      updateData.resolvedByMembership = actorMembership.id;
      updateData.resolvedAt = new Date().toISOString();
    }

    if (nextStatus === 'OPEN' || nextStatus === 'IN_PROGRESS' || nextStatus === 'ACKNOWLEDGED') {
      if (body.resolutionSummary !== undefined && typeof body.resolutionSummary === 'string') {
        updateData.resolutionSummary = body.resolutionSummary.trim() || null;
      }
    }

    await strapi.documents(PROJECT_ISSUE_UID).update({
      documentId: existing.documentId,
      data: updateData,
    });

    if (nextStatus !== prevStatus) {
      const commentBody =
        nextStatus === 'RESOLVED' && updateData.resolutionSummary
          ? `Status changed from ${prevStatus} to ${nextStatus}. Resolution: ${updateData.resolutionSummary}`
          : `Status changed from ${prevStatus} to ${nextStatus}.`;
      await strapi.documents(COMMENT_UID).create({
        data: {
          company: company.id,
          projectIssue: existing.id,
          authorMembership: actorMembership.id,
          body: commentBody,
          isStatusEvent: true,
          previousStatus: prevStatus,
          nextStatus,
        },
      });
    }

    const refreshed = await strapi.db.query(PROJECT_ISSUE_UID).findOne({
      where: { documentId: existing.documentId, company: { id: company.id } },
      populate: ISSUE_POPULATE,
    });

    ctx.body = { data: sanitizeIssue(refreshed, true) };
  },

  async addComment(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(PROJECT_ISSUE_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: ISSUE_POPULATE,
    });
    if (!existing) {
      throw new NotFoundError('Project issue not found');
    }

    const isManager = isManagerPortalMembership(actorMembership.membershipType);
    const isReporter = Number(existing.reportedByMembership?.id) === Number(actorMembership.id);
    if (!isManager && !isReporter) {
      sendForbidden(ctx, 'You can only comment on your own reported issues');
      return;
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(body, ['body'], 'Only comment body is allowed');
    const text = requireNonEmptyString(body.body, 'body', { minLength: 1, maxLength: 4000 });

    const created = await strapi.documents(COMMENT_UID).create({
      data: {
        company: company.id,
        projectIssue: existing.id,
        authorMembership: actorMembership.id,
        body: text,
        isStatusEvent: false,
      },
      populate: { authorMembership: { populate: ['user'] } },
    });

    // Notify the single Manager when a Resource replies
    if (!isManager && existing.assignedToMembership?.id) {
      await strapi.documents(NOTIFICATION_UID).create({
        data: {
          company: company.id,
          recipientMembership: existing.assignedToMembership.id,
          projectIssue: existing.id,
          eventType: 'ISSUE_COMMENTED',
          message: `${actorMembership.displayName} commented on "${existing.title}" (${existing.project?.projectKey ?? 'Project'}).`,
          isRead: false,
        },
      });
    }

    ctx.status = 201;
    ctx.body = { data: sanitizeComment(created) };
  },
};
