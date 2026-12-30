import { errors } from '@strapi/utils';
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

const KB_ARTICLE_UID = 'api::kb-article.kb-article';
const PROJECT_UID = 'api::project.project';
const ALLOCATION_UID = 'api::project-allocation.project-allocation';
const TASK_UID = 'api::project-task.project-task';
const DEPENDENCY_UID = 'api::dependency.dependency';

const KB_CATEGORIES = [
  'FRONTEND',
  'BACKEND',
  'DATABASE',
  'DEVOPS',
  'TESTING',
  'DESIGN',
  'DOCUMENTATION',
  'OTHER',
] as const;

const KB_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
const KB_RESOURCE_TYPES = ['KT_DOC', 'RECORDING_VIDEO', 'NOTES'] as const;

function sanitizeOptionalVideoUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (trimmed.length > 1000) {
    throw new ValidationError('videoUrl must be 1000 characters or fewer');
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new ValidationError('videoUrl must start with https:// or http://');
    }
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    throw new ValidationError('Please provide a valid recording URL (https:// or http://)');
  }
  return trimmed;
}

const KB_POPULATE = {
  company: true,
  project: true,
  attachments: true,
  authorMembership: {
    populate: { user: true },
  },
  relatedTask: {
    populate: { project: true },
  },
  relatedDependency: {
    populate: {
      project: true,
      dependentTask: true,
      predecessorTask: true,
    },
  },
} as const;

function sanitizeKbArticle(article: any) {
  if (!article || typeof article !== 'object') return null;

  return {
    documentId: article.documentId ?? null,
    title: article.title ?? '',
    slug: article.slug ?? '',
    summary: article.summary ?? null,
    content: article.content ?? '',
    category: article.category ?? 'OTHER',
    tags: Array.isArray(article.tags) ? article.tags : [],
    status: article.status ?? 'DRAFT',
    resourceType: article.resourceType ?? 'KT_DOC',
    videoUrl: article.videoUrl ?? null,
    attachments: Array.isArray(article.attachments)
      ? article.attachments.map((f: any) => ({
          id: Number(f.id),
          documentId: f.documentId ?? null,
          name: String(f.name ?? 'file'),
          ext: f.ext ? String(f.ext) : '',
          mime: String(f.mime ?? 'application/octet-stream'),
          size: Number(f.size ?? 0),
          url: String(f.url ?? ''),
        }))
      : [],
    articlePublishedAt: article.articlePublishedAt ?? null,
    company: article.company ? sanitizeCompany(article.company) : null,
    project: article.project
      ? {
          documentId: article.project.documentId,
          name: article.project.name,
          projectKey: article.project.projectKey,
          status: article.project.status ?? null,
        }
      : null,
    authorMembership: article.authorMembership
      ? sanitizeCompanyMembership(article.authorMembership)
      : null,
    relatedTask: article.relatedTask
      ? {
          documentId: article.relatedTask.documentId,
          title: article.relatedTask.title,
          status: article.relatedTask.status,
          project: article.relatedTask.project
            ? {
                documentId: article.relatedTask.project.documentId,
                name: article.relatedTask.project.name,
                projectKey: article.relatedTask.project.projectKey,
              }
            : null,
        }
      : null,
    relatedDependency: article.relatedDependency
      ? {
          documentId: article.relatedDependency.documentId,
          category: article.relatedDependency.category,
          relationshipType: article.relatedDependency.relationshipType ?? null,
          status: article.relatedDependency.status,
          externalTitle: article.relatedDependency.externalTitle ?? null,
          dependentTask: article.relatedDependency.dependentTask
            ? {
                documentId: article.relatedDependency.dependentTask.documentId,
                title: article.relatedDependency.dependentTask.title,
              }
            : null,
          predecessorTask: article.relatedDependency.predecessorTask
            ? {
                documentId: article.relatedDependency.predecessorTask.documentId,
                title: article.relatedDependency.predecessorTask.title,
              }
            : null,
        }
      : null,
    createdAt: article.createdAt ?? null,
    updatedAt: article.updatedAt ?? null,
  };
}

function slugifyText(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180);

  return base || 'article';
}

function normalizeTags(rawTags: unknown): string[] {
  if (rawTags === undefined || rawTags === null) return [];
  if (!Array.isArray(rawTags)) {
    throw new ValidationError('tags must be an array of strings');
  }
  const normalized = Array.from(
    new Set(
      rawTags
        .map((t) => (typeof t === 'string' ? t.trim() : ''))
        .filter((t) => t.length > 0 && t.length <= 40)
    )
  );
  if (normalized.length > 12) {
    throw new ValidationError('A maximum of 12 tags is allowed per article');
  }
  return normalized;
}

async function resolveUniqueSlug(
  ctx: any,
  strapi: any,
  companyId: number,
  title: string,
  explicitSlug?: unknown,
  excludeDocumentId?: string
): Promise<{ slug: string; slugKey: string }> {
  if (typeof explicitSlug === 'string' && explicitSlug.trim().length > 0) {
    const clean = slugifyText(explicitSlug);
    const slugKey = `${companyId}:${clean}`;
    const existing = await strapi.db.query(KB_ARTICLE_UID).findOne({
      where: { slugKey },
    });
    if (existing && existing.documentId !== excludeDocumentId) {
      throwConflict(ctx, `An article with slug "${clean}" already exists in your company`);
    }
    return { slug: clean, slugKey };
  }

  const baseSlug = slugifyText(title);
  let candidate = baseSlug;
  let suffix = 2;

  while (suffix <= 50) {
    const slugKey = `${companyId}:${candidate}`;
    const existing = await strapi.db.query(KB_ARTICLE_UID).findOne({
      where: { slugKey },
    });
    if (!existing || existing.documentId === excludeDocumentId) {
      return { slug: candidate, slugKey };
    }
    candidate = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  throwConflict(ctx, 'Unable to generate a unique slug for this article');
}

async function resolveOptionalRelations(
  strapi: any,
  companyId: number,
  body: Record<string, any>,
  existing?: any
) {
  let project = existing?.project ?? null;
  if (body.projectDocumentId !== undefined) {
    const rawProjectDocId =
      typeof body.projectDocumentId === 'string' ? body.projectDocumentId.trim() : '';
    if (!rawProjectDocId) {
      project = null;
    } else {
      project = await strapi.db.query(PROJECT_UID).findOne({
        where: { documentId: rawProjectDocId, company: { id: companyId } },
      });
      if (!project) {
        throw new NotFoundError('Project not found in your company');
      }
    }
  }

  let relatedTask = existing?.relatedTask ?? null;
  if (body.relatedTaskDocumentId !== undefined) {
    const rawTaskDocId =
      typeof body.relatedTaskDocumentId === 'string' ? body.relatedTaskDocumentId.trim() : '';
    if (!rawTaskDocId) {
      relatedTask = null;
    } else {
      relatedTask = await strapi.db.query(TASK_UID).findOne({
        where: { documentId: rawTaskDocId, company: { id: companyId } },
        populate: { project: true },
      });
      if (!relatedTask) {
        throw new NotFoundError('Related task not found in your company');
      }
    }
  }

  let relatedDependency = existing?.relatedDependency ?? null;
  if (body.relatedDependencyDocumentId !== undefined) {
    const rawDepDocId =
      typeof body.relatedDependencyDocumentId === 'string'
        ? body.relatedDependencyDocumentId.trim()
        : '';
    if (!rawDepDocId) {
      relatedDependency = null;
    } else {
      relatedDependency = await strapi.db.query(DEPENDENCY_UID).findOne({
        where: { documentId: rawDepDocId, company: { id: companyId } },
        populate: { project: true },
      });
      if (!relatedDependency) {
        throw new NotFoundError('Related dependency not found in your company');
      }
    }
  }

  if (project && relatedTask && relatedTask.project?.id !== project.id) {
    throw new ValidationError('Related task must belong to the selected project');
  }

  if (project && relatedDependency && relatedDependency.project?.id !== project.id) {
    throw new ValidationError('Related dependency must belong to the selected project');
  }

  return { project, relatedTask, relatedDependency };
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const isManager = isManagerPortalMembership(actorMembership.membershipType);
    const { page, pageSize } = parsePagination(ctx.query);

    const andConditions: Record<string, any>[] = [{ company: { id: company.id } }];

    const statusFilter =
      typeof ctx.query?.status === 'string' ? ctx.query.status.trim().toUpperCase() : '';

    if (isManager) {
      if (statusFilter) {
        validateEnum(statusFilter, KB_STATUSES, 'status');
        andConditions.push({ status: statusFilter });
      } else {
        // Normal listing excludes ARCHIVED unless explicitly requested
        andConditions.push({ status: { $in: ['PUBLISHED', 'DRAFT'] } });
      }
    } else {
      // Resource: sees all company PUBLISHED articles + own DRAFT articles; never ARCHIVED or others' DRAFTs
      if (statusFilter === 'ARCHIVED') {
        return {
          data: [],
          meta: { pagination: { page, pageSize, pageCount: 0, total: 0 } },
        };
      }
      if (statusFilter === 'DRAFT') {
        andConditions.push({
          status: 'DRAFT',
          authorMembership: { id: actorMembership.id },
        });
      } else if (statusFilter === 'PUBLISHED') {
        andConditions.push({ status: 'PUBLISHED' });
      } else {
        andConditions.push({
          $or: [
            { status: 'PUBLISHED' },
            { status: 'DRAFT', authorMembership: { id: actorMembership.id } },
          ],
        });
      }
    }

    const categoryFilter =
      typeof ctx.query?.category === 'string' ? ctx.query.category.trim().toUpperCase() : '';
    if (categoryFilter) {
      validateEnum(categoryFilter, KB_CATEGORIES, 'category');
      andConditions.push({ category: categoryFilter });
    }

    const projectFilter =
      typeof ctx.query?.project === 'string' ? ctx.query.project.trim() : '';
    if (projectFilter) {
      const project = await strapi.db.query(PROJECT_UID).findOne({
        where: { documentId: projectFilter, company: { id: company.id } },
      });
      if (!project) {
        return {
          data: [],
          meta: { pagination: { page, pageSize, pageCount: 0, total: 0 } },
        };
      }
      if (!isManager) {
        if (project.status === 'ARCHIVED') {
          throw new ForbiddenError('This project is archived and not accessible');
        }
        const activeAlloc = await strapi.db.query(ALLOCATION_UID).findOne({
          where: {
            company: { id: company.id },
            resourceMembership: { id: actorMembership.id },
            project: { id: project.id },
            status: 'ACTIVE',
          },
        });
        if (!activeAlloc) {
          throw new ForbiddenError('You do not have access to KT resources for this project');
        }
      }
      andConditions.push({ project: { id: project.id } });
    } else if (!isManager) {
      const allocations = await strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          status: 'ACTIVE',
        },
        populate: { project: true },
      });
      const activeProjectIds = Array.from(
        new Set(
          (allocations as any[])
            .filter((a) => a.project && a.project.status !== 'ARCHIVED')
            .map((a) => Number(a.project.id))
            .filter((id) => Number.isInteger(id) && id > 0)
        )
      );
      if (activeProjectIds.length > 0) {
        andConditions.push({
          $or: [{ project: null }, { project: { id: { $in: activeProjectIds } } }],
        });
      } else {
        andConditions.push({ project: null });
      }
    }

    const search = typeof ctx.query?.search === 'string' ? ctx.query.search.trim() : '';
    if (search) {
      andConditions.push({
        $or: [
          { title: { $containsi: search } },
          { summary: { $containsi: search } },
          { content: { $containsi: search } },
        ],
      });
    }

    const where = andConditions.length === 1 ? andConditions[0] : { $and: andConditions };

    const [articles, total] = await Promise.all([
      strapi.db.query(KB_ARTICLE_UID).findMany({
        where,
        populate: KB_POPULATE,
        orderBy: [{ updatedAt: 'desc' }],
        offset: (page - 1) * pageSize,
        limit: pageSize,
      }),
      strapi.db.query(KB_ARTICLE_UID).count({ where }),
    ]);

    return {
      data: articles.map(sanitizeKbArticle),
      meta: {
        pagination: {
          page,
          pageSize,
          pageCount: Math.ceil(total / pageSize),
          total,
        },
      },
    };
  },

  async findOne(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const isManager = isManagerPortalMembership(actorMembership.membershipType);
    const documentId = ctx.params?.documentId;

    if (!documentId) {
      throw new ValidationError('Article documentId is required');
    }

    const article = await strapi.db.query(KB_ARTICLE_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: KB_POPULATE,
    });

    if (!article) {
      throw new NotFoundError('Knowledge article not found');
    }

    if (!isManager) {
      if (article.status === 'ARCHIVED') {
        throw new NotFoundError('Knowledge article not found');
      }
      if (
        article.status === 'DRAFT' &&
        article.authorMembership?.id !== actorMembership.id
      ) {
        throw new ForbiddenError('You do not have access to another member’s draft article');
      }
    }

    return {
      data: sanitizeKbArticle(article),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const isManager = isManagerPortalMembership(actorMembership.membershipType);

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      [
        'title',
        'slug',
        'summary',
        'content',
        'category',
        'tags',
        'status',
        'resourceType',
        'videoUrl',
        'attachmentIds',
        'projectDocumentId',
        'relatedTaskDocumentId',
        'relatedDependencyDocumentId',
      ],
      'Disallowed fields in knowledge article payload'
    );

    const title = requireNonEmptyString(body.title, 'title', { maxLength: 200 });
    const rawContent = typeof body.content === 'string' ? body.content.trim() : '';
    const summary = optionalNullableString(body.summary, 'summary', { maxLength: 1000 });
    const category = body.category
      ? validateEnum(String(body.category).trim().toUpperCase(), KB_CATEGORIES, 'category')
      : 'OTHER';
    const resourceType = body.resourceType
      ? validateEnum(String(body.resourceType).trim().toUpperCase(), KB_RESOURCE_TYPES, 'resourceType')
      : 'KT_DOC';
    const videoUrl = sanitizeOptionalVideoUrl(body.videoUrl);
    const attachmentIds = Array.isArray(body.attachmentIds)
      ? body.attachmentIds.map((id: any) => Number(id)).filter((id: number) => Number.isInteger(id) && id > 0)
      : [];
    const content =
      rawContent ||
      (videoUrl ? `Project recording video: ${videoUrl}` : attachmentIds.length > 0 ? 'Attached KT file(s).' : '');
    if (!content) {
      throw new ValidationError('Please add written notes, upload a file, or provide a video link');
    }
    const tags = normalizeTags(body.tags);

    let status: (typeof KB_STATUSES)[number] = 'DRAFT';
    if (body.status !== undefined) {
      const requestedStatus = validateEnum(
        String(body.status).trim().toUpperCase(),
        KB_STATUSES,
        'status'
      );
      if (!isManager && requestedStatus !== 'DRAFT') {
        throw new ForbiddenError('Resources can only create knowledge articles as drafts');
      }
      if (requestedStatus === 'ARCHIVED') {
        throw new ValidationError('Cannot create a new article directly in ARCHIVED status');
      }
      status = requestedStatus;
    }

    const { slug, slugKey } = await resolveUniqueSlug(ctx, strapi, company.id, title, body.slug);
    const { project, relatedTask, relatedDependency } = await resolveOptionalRelations(
      strapi,
      company.id,
      body
    );

    let created: any;
    try {
      created = await strapi.documents(KB_ARTICLE_UID).create({
        data: {
          title,
          slug,
          slugKey,
          summary: summary ?? null,
          content,
          category,
          tags,
          status,
          resourceType,
          videoUrl,
          ...(attachmentIds.length > 0 ? { attachments: attachmentIds } : {}),
          articlePublishedAt: status === 'PUBLISHED' ? new Date().toISOString() : null,
          company: company.id,
          project: project ? project.id : null,
          authorMembership: actorMembership.id,
          relatedTask: relatedTask ? relatedTask.id : null,
          relatedDependency: relatedDependency ? relatedDependency.id : null,
        },
        populate: KB_POPULATE,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throwConflict(ctx, 'An article with this slug already exists in your company');
      }
      throw error;
    }

    ctx.status = 201;
    return {
      data: sanitizeKbArticle(created),
    };
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const isManager = isManagerPortalMembership(actorMembership.membershipType);
    const documentId = ctx.params?.documentId;

    if (!documentId) {
      throw new ValidationError('Article documentId is required');
    }

    const existing = await strapi.db.query(KB_ARTICLE_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: KB_POPULATE,
    });

    if (!existing) {
      throw new NotFoundError('Knowledge article not found');
    }

    if (!isManager) {
      if (existing.authorMembership?.id !== actorMembership.id) {
        throw new ForbiddenError('You can only edit your own knowledge articles');
      }
      if (existing.status === 'ARCHIVED') {
        throw new ForbiddenError('Archived articles cannot be edited by Resource accounts');
      }
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      [
        'title',
        'slug',
        'summary',
        'content',
        'category',
        'tags',
        'status',
        'resourceType',
        'videoUrl',
        'attachmentIds',
        'projectDocumentId',
        'relatedTaskDocumentId',
        'relatedDependencyDocumentId',
      ],
      'Disallowed fields in knowledge article payload'
    );

    const nextTitle =
      body.title !== undefined
        ? requireNonEmptyString(body.title, 'title', { maxLength: 200 })
        : existing.title;
    const nextContent =
      body.content !== undefined
        ? requireNonEmptyString(body.content, 'content', { maxLength: 50000 })
        : existing.content;
    const nextSummary =
      body.summary !== undefined
        ? optionalNullableString(body.summary, 'summary', { maxLength: 1000 })
        : existing.summary;
    const nextCategory =
      body.category !== undefined
        ? validateEnum(String(body.category).trim().toUpperCase(), KB_CATEGORIES, 'category')
        : existing.category;
    const nextResourceType =
      body.resourceType !== undefined
        ? validateEnum(
            String(body.resourceType).trim().toUpperCase(),
            KB_RESOURCE_TYPES,
            'resourceType'
          )
        : existing.resourceType ?? 'KT_DOC';
    const nextVideoUrl =
      body.videoUrl !== undefined ? sanitizeOptionalVideoUrl(body.videoUrl) : existing.videoUrl ?? null;
    const nextAttachmentIds = Array.isArray(body.attachmentIds)
      ? body.attachmentIds.map((id: any) => Number(id)).filter((id: number) => Number.isInteger(id) && id > 0)
      : undefined;
    const nextTags = body.tags !== undefined ? normalizeTags(body.tags) : existing.tags ?? [];

    let nextStatus = existing.status;
    let nextPublishedAt = existing.articlePublishedAt;
    if (body.status !== undefined) {
      const requestedStatus = validateEnum(
        String(body.status).trim().toUpperCase(),
        KB_STATUSES,
        'status'
      );
      if (!isManager && requestedStatus !== existing.status) {
        throw new ForbiddenError('Only Managers or Primary Owners can publish or archive articles');
      }
      nextStatus = requestedStatus;
      if (requestedStatus === 'PUBLISHED' && !nextPublishedAt) {
        nextPublishedAt = new Date().toISOString();
      }
    }

    let nextSlug = existing.slug;
    let nextSlugKey = existing.slugKey;
    if (body.slug !== undefined) {
      const resolved = await resolveUniqueSlug(
        ctx,
        strapi,
        company.id,
        nextTitle,
        body.slug,
        existing.documentId
      );
      nextSlug = resolved.slug;
      nextSlugKey = resolved.slugKey;
    }

    const { project, relatedTask, relatedDependency } = await resolveOptionalRelations(
      strapi,
      company.id,
      body,
      existing
    );

    let updated: any;
    try {
      updated = await strapi.documents(KB_ARTICLE_UID).update({
        documentId,
        data: {
          title: nextTitle,
          slug: nextSlug,
          slugKey: nextSlugKey,
          summary: nextSummary ?? null,
          content: nextContent,
          category: nextCategory,
          tags: nextTags,
          status: nextStatus,
          resourceType: nextResourceType,
          videoUrl: nextVideoUrl,
          ...(nextAttachmentIds !== undefined ? { attachments: nextAttachmentIds } : {}),
          articlePublishedAt: nextPublishedAt,
          project: project ? project.id : null,
          relatedTask: relatedTask ? relatedTask.id : null,
          relatedDependency: relatedDependency ? relatedDependency.id : null,
        },
        populate: KB_POPULATE,
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throwConflict(ctx, 'An article with this slug already exists in your company');
      }
      throw error;
    }

    return {
      data: sanitizeKbArticle(updated),
    };
  },

  async publish(ctx: any) {
    const company = ctx.state.company;
    const documentId = ctx.params?.documentId;

    if (!documentId) {
      throw new ValidationError('Article documentId is required');
    }

    const existing = await strapi.db.query(KB_ARTICLE_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: KB_POPULATE,
    });

    if (!existing) {
      throw new NotFoundError('Knowledge article not found');
    }

    const updated = await strapi.documents(KB_ARTICLE_UID).update({
      documentId,
      data: {
        status: 'PUBLISHED',
        articlePublishedAt: existing.articlePublishedAt ?? new Date().toISOString(),
      },
      populate: KB_POPULATE,
    });

    return {
      data: sanitizeKbArticle(updated),
    };
  },

  async archive(ctx: any) {
    const company = ctx.state.company;
    const documentId = ctx.params?.documentId;

    if (!documentId) {
      throw new ValidationError('Article documentId is required');
    }

    const existing = await strapi.db.query(KB_ARTICLE_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: KB_POPULATE,
    });

    if (!existing) {
      throw new NotFoundError('Knowledge article not found');
    }

    const updated = await strapi.documents(KB_ARTICLE_UID).update({
      documentId,
      data: {
        status: 'ARCHIVED',
      },
      populate: KB_POPULATE,
    });

    return {
      data: sanitizeKbArticle(updated),
    };
  },

  async delete(ctx: any) {
    const company = ctx.state.company;
    const documentId = ctx.params?.documentId;

    if (!documentId) {
      throw new ValidationError('Article documentId is required');
    }

    const existing = await strapi.db.query(KB_ARTICLE_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
    });

    if (!existing) {
      throw new NotFoundError('Knowledge article not found');
    }

    await strapi.documents(KB_ARTICLE_UID).delete({ documentId });

    return {
      data: {
        documentId,
        deleted: true,
      },
    };
  },
};
