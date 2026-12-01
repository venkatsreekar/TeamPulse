import { errors } from '@strapi/utils';
import { isAdminOrLead, isDeveloper, requireActiveUser } from '../../../utils/roles';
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

const BLOCKER_SEVERITIES = ['Low', 'Medium', 'High'] as const;
const BLOCKER_STATUSES = ['Open', 'In Progress', 'Resolved'] as const;

const BLOCKER_POPULATE = {
  reportedBy: { populate: USER_SAFE_POPULATE },
  assignedTo: { populate: USER_SAFE_POPULATE },
};

async function getConvertedBlockerDocumentIds(documentIds: string[]): Promise<Set<string>> {
  if (documentIds.length === 0) {
    return new Set<string>();
  }

  const articles = await strapi.db.query(KNOWLEDGE_UID).findMany({
    where: {
      sourceBlockerKey: { $in: documentIds },
    },
    select: ['sourceBlockerKey'],
  });

  return new Set(
    articles
      .map((a: any) => a.sourceBlockerKey)
      .filter((key: unknown): key is string => typeof key === 'string' && key.length > 0)
  );
}

export default {
  async find(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const { page, pageSize } = parsePagination(ctx.query);

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';
    const severityFilter = typeof ctx.query?.severity === 'string' ? ctx.query.severity.trim() : '';
    const assignedToFilter = ctx.query?.assignedTo;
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

    if (isDeveloper(currentUser)) {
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

    const convertedIds = await getConvertedBlockerDocumentIds(
      blockers.map((b: any) => b.documentId)
    );

    ctx.body = {
      data: blockers.map((blocker: any) =>
        sanitizeBlocker(blocker, {
          hasKnowledgeArticle: convertedIds.has(blocker.documentId),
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

    const convertedIds = await getConvertedBlockerDocumentIds([blocker.documentId]);

    ctx.body = {
      data: sanitizeBlocker(blocker, {
        hasKnowledgeArticle: convertedIds.has(blocker.documentId),
      }),
    };
  },

  async create(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    if (!isDeveloper(currentUser)) {
      throw new ForbiddenError('Only Developers can report blockers');
    }

    const body = unwrapBodyData(ctx);

    if (body.assignedTo !== undefined && body.assignedTo !== null && body.assignedTo !== '') {
      throw new ForbiddenError('Developers cannot assign blockers to team members');
    }

    assertOnlyAllowedKeys(
      body,
      ['title', 'description', 'severity'],
      'Developers can only provide title, description, and severity when reporting a blocker'
    );

    const title = requireNonEmptyString(body.title, 'title', { minLength: 2, maxLength: 200 });
    const description = requireNonEmptyString(body.description, 'description', { minLength: 1 });
    const severity =
      body.severity !== undefined
        ? validateEnum(body.severity, BLOCKER_SEVERITIES, 'severity')
        : 'Medium';

    const created = await strapi.documents(BLOCKER_UID).create({
      data: {
        title,
        description,
        severity,
        status: 'Open',
        reportedBy: currentUser.id,
        assignedTo: null,
        resolutionNotes: null,
        resolvedAt: null,
      },
      populate: BLOCKER_POPULATE,
    });

    ctx.status = 201;
    ctx.body = {
      data: sanitizeBlocker(created, { hasKnowledgeArticle: false }),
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

    if (isDeveloper(currentUser)) {
      if (Number(existing.assignedTo?.id) !== Number(currentUser.id)) {
        throw new ForbiddenError('You can only update or resolve blockers assigned to you');
      }

      assertOnlyAllowedKeys(
        body,
        ['status', 'resolutionNotes'],
        'Developers can only update status and resolutionNotes on assigned blockers'
      );

      if (body.status !== undefined) {
        updateData.status = validateEnum(body.status, BLOCKER_STATUSES, 'status');
      }
      if (body.resolutionNotes !== undefined) {
        updateData.resolutionNotes =
          optionalNullableString(body.resolutionNotes, 'resolutionNotes') ?? null;
      }
    } else if (isAdminOrLead(currentUser)) {
      assertOnlyAllowedKeys(
        body,
        ['title', 'description', 'severity', 'status', 'assignedTo', 'resolutionNotes'],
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

    const convertedIds = await getConvertedBlockerDocumentIds([updated.documentId]);

    ctx.body = {
      data: sanitizeBlocker(updated, {
        hasKnowledgeArticle: convertedIds.has(updated.documentId),
      }),
    };
  },
};
