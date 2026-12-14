import { errors } from '@strapi/utils';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import { isAdmin, isTeamLead, requireActiveUser } from '../../../utils/roles';
import { canViewBlocker, sanitizeKnowledgeArticle } from '../../../utils/sanitize';
import { USER_SAFE_POPULATE } from '../../../utils/users';
import {
  assertOnlyAllowedKeys,
  parsePagination,
  requireNonEmptyString,
  unwrapBodyData,
  validateEnum,
  validateOptionalHttpUrl,
} from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const KNOWLEDGE_UID = 'api::knowledge-article.knowledge-article';
const BLOCKER_UID = 'api::blocker.blocker';

const KNOWLEDGE_CATEGORIES = ['Frontend', 'Backend', 'Database', 'DevOps', 'Other'] as const;

const KNOWLEDGE_POPULATE = {
  author: { populate: USER_SAFE_POPULATE },
  sourceBlocker: {
    fields: ['documentId', 'title', 'status', 'severity', 'resolvedAt'] as (
      | 'documentId'
      | 'title'
      | 'status'
      | 'severity'
      | 'resolvedAt'
    )[],
    populate: {
      reportedBy: { fields: ['id'] as ['id'] },
      assignedTo: { fields: ['id'] as ['id'] },
    },
  },
};

function extractBlockerDocumentId(input: unknown): string | null {
  if (input === undefined || input === null || input === '') {
    return null;
  }
  if (typeof input === 'string') {
    return input.trim() || null;
  }
  if (typeof input === 'object' && input !== null) {
    const obj = input as Record<string, unknown>;
    if (typeof obj.documentId === 'string' && obj.documentId.trim()) {
      return obj.documentId.trim();
    }
  }
  throw new ValidationError('sourceBlocker must be a blocker documentId string');
}

export default {
  async find(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const { page, pageSize } = parsePagination(ctx.query);

    const categoryFilter = typeof ctx.query?.category === 'string' ? ctx.query.category.trim() : '';
    const search = typeof ctx.query?.q === 'string' ? ctx.query.q.trim() : '';

    const filters: Record<string, any> = {};

    if (categoryFilter) {
      validateEnum(categoryFilter, KNOWLEDGE_CATEGORIES, 'category');
      filters.category = categoryFilter;
    }

    if (search) {
      filters.$or = [
        { title: { $containsi: search } },
        { summary: { $containsi: search } },
        { content: { $containsi: search } },
      ];
    }

    const [articles, total] = await Promise.all([
      strapi.documents(KNOWLEDGE_UID).findMany({
        filters,
        populate: KNOWLEDGE_POPULATE,
        sort: [{ createdAt: 'desc' }],
        limit: pageSize,
        start: (page - 1) * pageSize,
      }),
      strapi.documents(KNOWLEDGE_UID).count({ filters }),
    ]);

    ctx.body = {
      data: articles.map((article: any) => sanitizeKnowledgeArticle(article, currentUser)),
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

    const article = await strapi.documents(KNOWLEDGE_UID).findOne({
      documentId,
      populate: KNOWLEDGE_POPULATE,
    });

    if (!article) {
      throw new NotFoundError('Knowledge article not found');
    }

    ctx.body = {
      data: sanitizeKnowledgeArticle(article, currentUser),
    };
  },

  async create(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const body = unwrapBodyData(ctx);

    assertOnlyAllowedKeys(
      body,
      ['title', 'summary', 'content', 'sourceUrl', 'category', 'sourceBlocker'],
      'Invalid or unauthorized knowledge article fields'
    );

    const title = requireNonEmptyString(body.title, 'title', { minLength: 2, maxLength: 200 });
    const summary = requireNonEmptyString(body.summary, 'summary', { minLength: 1 });
    const content = requireNonEmptyString(body.content, 'content', { minLength: 1 });
    const sourceUrl = validateOptionalHttpUrl(body.sourceUrl, 'sourceUrl') ?? null;
    const category =
      body.category !== undefined
        ? validateEnum(body.category, KNOWLEDGE_CATEGORIES, 'category')
        : 'Other';

    const blockerDocId = extractBlockerDocumentId(body.sourceBlocker);
    let resolvedBlockerDocId: string | null = null;
    let resolvedBlockerKey: string | null = null;

    if (blockerDocId) {
      const blocker = await strapi.documents(BLOCKER_UID).findOne({
        documentId: blockerDocId,
        populate: {
          reportedBy: { fields: ['id'] },
          assignedTo: { fields: ['id'] },
        },
      });

      if (!blocker) {
        throw new NotFoundError('Source blocker not found');
      }

      if (!canViewBlocker(currentUser, blocker)) {
        throw new ForbiddenError('You do not have permission to reference this blocker');
      }

      if (blocker.status !== 'Resolved') {
        throw new ValidationError('Only resolved blockers can be converted into knowledge articles');
      }

      resolvedBlockerDocId = blocker.documentId;
      resolvedBlockerKey = blocker.documentId;
    }

    try {
      const created = await strapi.documents(KNOWLEDGE_UID).create({
        data: {
          title,
          summary,
          content,
          sourceUrl,
          category,
          author: currentUser.id,
          sourceBlocker: resolvedBlockerDocId,
          sourceBlockerKey: resolvedBlockerKey,
        },
        populate: KNOWLEDGE_POPULATE,
      });

      ctx.status = 201;
      ctx.body = {
        data: sanitizeKnowledgeArticle(created, currentUser),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'A knowledge article already exists for this blocker');
      }
      throw err;
    }
  },

  async update(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const documentId = ctx.params.documentId || ctx.params.id;

    const existing = (await strapi.documents(KNOWLEDGE_UID).findOne({
      documentId,
      populate: KNOWLEDGE_POPULATE,
    })) as any;

    if (!existing) {
      throw new NotFoundError('Knowledge article not found');
    }

    if (isAdmin(currentUser)) {
      throw new ForbiddenError('Admins cannot edit knowledge articles');
    }

    const isOwner = Number(existing.author?.id) === Number(currentUser.id);
    if (!isTeamLead(currentUser) && !isOwner) {
      throw new ForbiddenError('Only the article author or Team Lead can edit this article');
    }

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    assertOnlyAllowedKeys(
      body,
      ['title', 'summary', 'content', 'sourceUrl', 'category'],
      'Invalid or immutable knowledge article fields'
    );

    const updateData: Record<string, any> = {};

    if (body.title !== undefined) {
      updateData.title = requireNonEmptyString(body.title, 'title', {
        minLength: 2,
        maxLength: 200,
      });
    }
    if (body.summary !== undefined) {
      updateData.summary = requireNonEmptyString(body.summary, 'summary', { minLength: 1 });
    }
    if (body.content !== undefined) {
      updateData.content = requireNonEmptyString(body.content, 'content', { minLength: 1 });
    }
    if (body.sourceUrl !== undefined) {
      updateData.sourceUrl = validateOptionalHttpUrl(body.sourceUrl, 'sourceUrl') ?? null;
    }
    if (body.category !== undefined) {
      updateData.category = validateEnum(body.category, KNOWLEDGE_CATEGORIES, 'category');
    }

    const updated = await strapi.documents(KNOWLEDGE_UID).update({
      documentId,
      data: updateData,
      populate: KNOWLEDGE_POPULATE,
    });

    ctx.body = {
      data: sanitizeKnowledgeArticle(updated, currentUser),
    };
  },
};
