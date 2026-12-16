import { errors } from '@strapi/utils';
import { isAdminOrLead, isDeveloperOrTester, requireActiveUser } from '../../../utils/roles';
import { canViewBlocker, sanitizeBlocker } from '../../../utils/sanitize';
import { findUserByIdOrDocumentId, resolveActiveAssigneeId, USER_SAFE_POPULATE } from '../../../utils/users';
import {
  assertOnlyAllowedKeys,
  optionalNullableString,
  parsePagination,
  requireNonEmptyString,
  unwrapBodyData,
  validateEnum,
} from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const BLOCKER_UID = 'api::blocker.blocker';
const KNOWLEDGE_UID = 'api::knowledge-article.knowledge-article';
const TASK_UID = 'api::task.task';

const BLOCKER_SEVERITIES = ['Low', 'Medium', 'High'] as const;
const BLOCKER_STATUSES = ['Open', 'In Progress', 'Resolved'] as const;

const BLOCKER_POPULATE = {
  reportedBy: { populate: USER_SAFE_POPULATE },
  assignedTo: { populate: USER_SAFE_POPULATE },
  relatedTask: {
    fields: ['documentId', 'title', 'status', 'priority'] as (
      | 'documentId'
      | 'title'
      | 'status'
      | 'priority'
    )[],
  },
};

/**
 * Validates and resolves an optional relatedTask reference to its internal Task ID.
 * Developers may only link blockers to tasks assigned to them.
 */
async function resolveRelatedTaskId(currentUser: any, rawValue: unknown): Promise<number | null> {
  if (rawValue === null || rawValue === '') {
    return null;
  }

  const ref = String(rawValue).trim();
  if (!ref) {
    return null;
  }

  let task = (await strapi.documents(TASK_UID).findOne({
    documentId: ref,
    populate: { assignee: { fields: ['id'] } },
  })) as any;

  if (!task && /^\d+$/.test(ref)) {
    task = await strapi.db.query(TASK_UID).findOne({
      where: { id: Number(ref) },
      populate: { assignee: { select: ['id'] } },
    });
  }

  if (!task) {
    throw new NotFoundError('Related task not found');
  }

  if (isDeveloperOrTester(currentUser) && Number(task.assignee?.id) !== Number(currentUser.id)) {
    throw new ForbiddenError('You can only link blockers to tasks assigned to you');
  }

  return Number(task.id);
}

/**
 * Maps each sourceBlockerKey (blocker documentId) to its linked Knowledge Article documentId.
 */
async function getConvertedBlockerMap(documentIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (documentIds.length === 0) {
    return map;
  }

  const articles = await strapi.db.query(KNOWLEDGE_UID).findMany({
    where: {
      sourceBlockerKey: { $in: documentIds },
    },
    select: ['documentId', 'sourceBlockerKey'],
  });

  for (const article of articles as Array<{ documentId?: unknown; sourceBlockerKey?: unknown }>) {
    if (
      typeof article.sourceBlockerKey === 'string' &&
      article.sourceBlockerKey.length > 0 &&
      typeof article.documentId === 'string' &&
      article.documentId.length > 0
    ) {
      map.set(article.sourceBlockerKey, article.documentId);
    }
  }

  return map;
}

export default {
  async find(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const { page, pageSize } = parsePagination(ctx.query);

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';
    const severityFilter = typeof ctx.query?.severity === 'string' ? ctx.query.severity.trim() : '';
    const assignedToFilter = ctx.query?.assignedTo;
    const relatedTaskFilter =
      typeof ctx.query?.relatedTask === 'string' ? ctx.query.relatedTask.trim() : '';
    const search = typeof ctx.query?.q === 'string' ? ctx.query.q.trim() : '';

    const andClauses: Record<string, any>[] = [];

    if (statusFilter) {
      validateEnum(statusFilter, BLOCKER_STATUSES, 'status');
      andClauses.push({ status: statusFilter });
    }

    if (severityFilter) {
      validateEnum(severityFilter, BLOCKER_SEVERITIES, 'severity');
      andClauses.push({ severity: severityFilter });
    }

    if (isDeveloperOrTester(currentUser)) {
      andClauses.push({
        $or: [
          { reportedBy: { id: currentUser.id } },
          { assignedTo: { id: currentUser.id } },
        ],
      });
    }

    if (assignedToFilter !== undefined && assignedToFilter !== '') {
      const targetUser = await findUserByIdOrDocumentId(strapi, String(assignedToFilter));
      if (!targetUser) {
        ctx.body = {
          data: [],
          meta: { pagination: { page, pageSize, pageCount: 1, total: 0 } },
        };
        return;
      }
      andClauses.push({ assignedTo: { id: targetUser.id } });
    }

    if (relatedTaskFilter) {
      andClauses.push({ relatedTask: { documentId: relatedTaskFilter } });
    }

    if (search) {
      andClauses.push({
        $or: [
          { title: { $containsi: search } },
          { description: { $containsi: search } },
        ],
      });
    }

    const filters = andClauses.length > 0 ? { $and: andClauses } : {};

    const [blockers, total] = await Promise.all([
      strapi.documents(BLOCKER_UID).findMany({
        filters,
        populate: BLOCKER_POPULATE,
        sort: [{ createdAt: 'desc' }],
        limit: pageSize,
        start: (page - 1) * pageSize,
      }),
      strapi.documents(BLOCKER_UID).count({ filters }),
    ]);

    const convertedMap = await getConvertedBlockerMap(
      blockers.map((b: any) => b.documentId)
    );

    ctx.body = {
      data: blockers.map((blocker: any) => {
        const linkedDocId = convertedMap.get(blocker.documentId) ?? null;
        return sanitizeBlocker(blocker, {
          hasKnowledgeArticle: linkedDocId !== null,
          knowledgeArticleDocumentId: linkedDocId,
        });
      }),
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

    const blocker = await strapi.documents(BLOCKER_UID).findOne({
      documentId,
      populate: BLOCKER_POPULATE,
    });

    if (!blocker) {
      throw new NotFoundError('Blocker not found');
    }

    if (!canViewBlocker(currentUser, blocker)) {
      throw new ForbiddenError('You do not have permission to view this blocker');
    }

    const convertedMap = await getConvertedBlockerMap([blocker.documentId]);
    const linkedDocId = convertedMap.get(blocker.documentId) ?? null;

    ctx.body = {
      data: sanitizeBlocker(blocker, {
        hasKnowledgeArticle: linkedDocId !== null,
        knowledgeArticleDocumentId: linkedDocId,
      }),
    };
  },

  async create(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    if (!isDeveloperOrTester(currentUser)) {
      throw new ForbiddenError('Only Developers or Testers can report blockers');
    }

    const body = unwrapBodyData(ctx);

    if (body.assignedTo !== undefined && body.assignedTo !== null && body.assignedTo !== '') {
      throw new ForbiddenError('Developers and Testers cannot assign blockers to team members');
    }

    assertOnlyAllowedKeys(
      body,
      ['title', 'description', 'severity', 'relatedTask'],
      'Developers and Testers can only provide title, description, severity, and relatedTask when reporting a blocker'
    );

    const title = requireNonEmptyString(body.title, 'title', { minLength: 2, maxLength: 200 });
    const description = requireNonEmptyString(body.description, 'description', { minLength: 1 });
    const severity =
      body.severity !== undefined
        ? validateEnum(body.severity, BLOCKER_SEVERITIES, 'severity')
        : 'Medium';
    const relatedTaskId =
      body.relatedTask !== undefined
        ? await resolveRelatedTaskId(currentUser, body.relatedTask)
        : null;

    const created = await strapi.documents(BLOCKER_UID).create({
      data: {
        title,
        description,
        severity,
        status: 'Open',
        reportedBy: currentUser.id,
        assignedTo: null,
        relatedTask: relatedTaskId,
        resolutionNotes: null,
        resolvedAt: null,
      },
      populate: BLOCKER_POPULATE,
    });

    ctx.status = 201;
    ctx.body = {
      data: sanitizeBlocker(created, {
        hasKnowledgeArticle: false,
        knowledgeArticleDocumentId: null,
      }),
    };
  },

  async update(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const documentId = ctx.params.documentId || ctx.params.id;

    const existing = (await strapi.documents(BLOCKER_UID).findOne({
      documentId,
      populate: BLOCKER_POPULATE,
    })) as any;

    if (!existing) {
      throw new NotFoundError('Blocker not found');
    }

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    const updateData: Record<string, any> = {};

    if (isDeveloperOrTester(currentUser)) {
      if (Number(existing.assignedTo?.id) !== Number(currentUser.id)) {
        throw new ForbiddenError('You can only update or resolve blockers assigned to you');
      }

      assertOnlyAllowedKeys(
        body,
        ['status', 'resolutionNotes'],
        'Developers and Testers can only update status and resolutionNotes on assigned blockers'
      );

      if (body.status !== undefined) {
        updateData.status = validateEnum(body.status, BLOCKER_STATUSES, 'status');
      }
      if (body.resolutionNotes !== undefined) {
        updateData.resolutionNotes =
          optionalNullableString(body.resolutionNotes, 'resolutionNotes') ?? null;
      }
      if (body.relatedTask !== undefined) {
        updateData.relatedTask = await resolveRelatedTaskId(currentUser, body.relatedTask);
      }
    } else if (isAdminOrLead(currentUser)) {
      assertOnlyAllowedKeys(
        body,
        ['title', 'description', 'severity', 'status', 'assignedTo', 'resolutionNotes', 'relatedTask'],
        'Invalid or immutable blocker fields'
      );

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
      if (body.severity !== undefined) {
        updateData.severity = validateEnum(body.severity, BLOCKER_SEVERITIES, 'severity');
      }
      if (body.status !== undefined) {
        updateData.status = validateEnum(body.status, BLOCKER_STATUSES, 'status');
      }
      if (body.assignedTo !== undefined) {
        if (body.assignedTo === null || body.assignedTo === '') {
          updateData.assignedTo = null;
        } else {
          updateData.assignedTo = await resolveActiveAssigneeId(
            strapi,
            body.assignedTo,
            'assignedTo'
          );
        }
      }
      if (body.resolutionNotes !== undefined) {
        updateData.resolutionNotes =
          optionalNullableString(body.resolutionNotes, 'resolutionNotes') ?? null;
      }
      if (body.relatedTask !== undefined) {
        updateData.relatedTask = await resolveRelatedTaskId(currentUser, body.relatedTask);
      }
    } else {
      throw new ForbiddenError('Insufficient permissions');
    }

    const finalStatus = updateData.status ?? existing.status;
    const finalResolutionNotes =
      updateData.resolutionNotes !== undefined
        ? updateData.resolutionNotes
        : existing.resolutionNotes ?? null;

    if (finalStatus === 'Resolved') {
      if (!finalResolutionNotes) {
        throw new ValidationError('resolutionNotes is required when resolving a blocker');
      }
      updateData.resolvedAt =
        existing.status === 'Resolved' && existing.resolvedAt
          ? existing.resolvedAt
          : new Date().toISOString();
    } else if (updateData.status !== undefined && existing.status === 'Resolved') {
      updateData.resolvedAt = null;
    }

    const updated = await strapi.documents(BLOCKER_UID).update({
      documentId,
      data: updateData,
      populate: BLOCKER_POPULATE,
    });

    if (!updated) {
      throw new NotFoundError('Blocker not found');
    }

    const convertedMap = await getConvertedBlockerMap([updated.documentId]);
    const linkedDocId = convertedMap.get(updated.documentId) ?? null;

    ctx.body = {
      data: sanitizeBlocker(updated, {
        hasKnowledgeArticle: linkedDocId !== null,
        knowledgeArticleDocumentId: linkedDocId,
      }),
    };
  },
};
