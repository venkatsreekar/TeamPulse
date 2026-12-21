import crypto from 'crypto';
import { errors } from '@strapi/utils';
import {
  assertNoDependencyCycleFromEdges,
  DEPENDENCY_CATEGORIES,
  DEPENDENCY_STATUSES,
  RELATIONSHIP_TYPES,
  type DependencyCategory,
  type RelationshipType,
} from '../../../utils/dependency-rules';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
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

const DEPENDENCY_UID = 'api::dependency.dependency';
const PROJECT_UID = 'api::project.project';
const TASK_UID = 'api::project-task.project-task';
const ALLOCATION_UID = 'api::project-allocation.project-allocation';

function sanitizeDependency(dep: any) {
  if (!dep || typeof dep !== 'object') return null;
  const isBlocking = dep.status !== 'COMPLETED';
  return {
    documentId: dep.documentId ?? null,
    category: dep.category as DependencyCategory,
    relationshipType: (dep.relationshipType ?? null) as RelationshipType | null,
    status: dep.status,
    isHoldingUpWork: isBlocking,
    description: dep.description ?? null,
    externalTitle: dep.externalTitle ?? null,
    externalOwner: dep.externalOwner ?? null,
    externalReference: dep.externalReference ?? null,
    expectedDate: dep.expectedDate ?? null,
    company: dep.company ? sanitizeCompany(dep.company) : null,
    project: dep.project
      ? {
          documentId: dep.project.documentId,
          name: dep.project.name,
          projectKey: dep.project.projectKey,
        }
      : null,
    dependentTask: dep.dependentTask
      ? {
          documentId: dep.dependentTask.documentId,
          title: dep.dependentTask.title,
          status: dep.dependentTask.status,
          team: dep.dependentTask.team
            ? { documentId: dep.dependentTask.team.documentId, name: dep.dependentTask.team.name }
            : null,
        }
      : null,
    predecessorTask: dep.predecessorTask
      ? {
          documentId: dep.predecessorTask.documentId,
          title: dep.predecessorTask.title,
          status: dep.predecessorTask.status,
          team: dep.predecessorTask.team
            ? { documentId: dep.predecessorTask.team.documentId, name: dep.predecessorTask.team.name }
            : null,
        }
      : null,
    createdByMembership: dep.createdByMembership
      ? sanitizeCompanyMembership(dep.createdByMembership)
      : null,
    createdAt: dep.createdAt ?? null,
    updatedAt: dep.updatedAt ?? null,
  };
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const { page, pageSize } = parsePagination(ctx.query);

    const projectFilter =
      typeof ctx.query?.projectDocumentId === 'string' ? ctx.query.projectDocumentId.trim() : '';
    const dependentTaskFilter =
      typeof ctx.query?.dependentTaskDocumentId === 'string'
        ? ctx.query.dependentTaskDocumentId.trim()
        : '';
    const categoryFilter =
      typeof ctx.query?.category === 'string' ? ctx.query.category.trim() : '';
    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (projectFilter) where.project = { documentId: projectFilter };
    if (dependentTaskFilter) where.dependentTask = { documentId: dependentTaskFilter };
    if (categoryFilter) where.category = validateEnum(categoryFilter, DEPENDENCY_CATEGORIES, 'category');
    if (statusFilter) where.status = validateEnum(statusFilter, DEPENDENCY_STATUSES, 'status');

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      const activeAllocs = await strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          status: 'ACTIVE',
        },
        populate: ['project'],
      });
      const allowedProjectIds = (activeAllocs as any[])
        .map((a) => Number(a.project?.id))
        .filter(Boolean);
      if (allowedProjectIds.length === 0) {
        ctx.body = {
          data: [],
          meta: { pagination: { page, pageSize, pageCount: 1, total: 0 } },
        };
        return;
      }
      where.project = { id: { $in: allowedProjectIds } };
    }

    const rows = await strapi.db.query(DEPENDENCY_UID).findMany({
      where,
      populate: {
        company: true,
        project: true,
        dependentTask: { populate: ['team'] },
        predecessorTask: { populate: ['team'] },
        createdByMembership: { populate: ['user'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    const total = rows.length;
    const start = (page - 1) * pageSize;

    ctx.body = {
      data: rows.slice(start, start + pageSize).map(sanitizeDependency),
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

    const dep = await strapi.db.query(DEPENDENCY_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        company: true,
        project: true,
        dependentTask: { populate: ['team'] },
        predecessorTask: { populate: ['team'] },
        createdByMembership: { populate: ['user'] },
      },
    });

    if (!dep) {
      throw new NotFoundError('Dependency not found');
    }

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      const activeAlloc = await strapi.db.query(ALLOCATION_UID).findOne({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
          project: { id: dep.project.id },
          status: 'ACTIVE',
        },
      });
      if (!activeAlloc) {
        throw new ForbiddenError('You do not have an active allocation on this project');
      }
    }

    ctx.body = {
      data: sanitizeDependency(dep),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const body = unwrapBodyData(ctx);

    assertOnlyAllowedKeys(
      body,
      [
        'projectDocumentId',
        'dependentTaskDocumentId',
        'predecessorTaskDocumentId',
        'category',
        'relationshipType',
        'status',
        'description',
        'externalTitle',
        'externalOwner',
        'externalReference',
        'expectedDate',
      ],
      'Invalid fields for dependency creation'
    );

    const projectDocId = requireNonEmptyString(body.projectDocumentId, 'projectDocumentId');
    const dependentTaskDocId = requireNonEmptyString(
      body.dependentTaskDocumentId,
      'dependentTaskDocumentId'
    );
    const category = validateEnum(body.category, DEPENDENCY_CATEGORIES, 'category');
    const status =
      body.status !== undefined
        ? validateEnum(body.status, DEPENDENCY_STATUSES, 'status')
        : 'PENDING';
    const description =
      optionalNullableString(body.description, 'description', { maxLength: 2000 }) ?? null;
    const expectedDate = validateOptionalDate(body.expectedDate, 'expectedDate') ?? null;

    const [project, dependentTask] = await Promise.all([
      strapi.db.query(PROJECT_UID).findOne({
        where: { documentId: projectDocId, company: { id: company.id } },
        populate: { managers: true },
      }),
      strapi.db.query(TASK_UID).findOne({
        where: { documentId: dependentTaskDocId, company: { id: company.id } },
        populate: ['project', 'team'],
      }),
    ]);

    if (!project) {
      throw new NotFoundError('Project not found in your company');
    }
    assertCanManageProject(ctx.state.membership, project);
    if (!dependentTask || Number(dependentTask.project?.id) !== Number(project.id)) {
      throw new NotFoundError('Dependent task not found in this project');
    }

    let predecessorTaskId: number | null = null;
    let relationshipType: RelationshipType | null = null;
    let externalTitle: string | null = null;
    let externalOwner: string | null = null;
    let externalReference: string | null = null;
    let dependencyUniqueKey = '';

    if (category === 'EXTERNAL') {
      if (body.predecessorTaskDocumentId) {
        throw new ValidationError('EXTERNAL dependencies must not reference an internal predecessorTask');
      }
      externalTitle = requireNonEmptyString(body.externalTitle, 'externalTitle', {
        minLength: 2,
        maxLength: 200,
      });
      externalOwner =
        optionalNullableString(body.externalOwner, 'externalOwner', { maxLength: 120 }) ?? null;
      externalReference =
        optionalNullableString(body.externalReference, 'externalReference', { maxLength: 200 }) ??
        null;
      if (
        body.relationshipType !== undefined &&
        body.relationshipType !== null &&
        body.relationshipType !== ''
      ) {
        relationshipType = validateEnum(
          body.relationshipType,
          RELATIONSHIP_TYPES,
          'relationshipType'
        );
      }
      dependencyUniqueKey = `EXT:${dependentTask.id}:${externalTitle.toLowerCase()}`;
    } else {
      const predDocId = requireNonEmptyString(
        body.predecessorTaskDocumentId,
        'predecessorTaskDocumentId'
      );
      relationshipType = validateEnum(
        body.relationshipType,
        RELATIONSHIP_TYPES,
        'relationshipType'
      );

      const predecessorTask = await strapi.db.query(TASK_UID).findOne({
        where: { documentId: predDocId, company: { id: company.id } },
        populate: ['project', 'team'],
      });

      if (!predecessorTask || Number(predecessorTask.project?.id) !== Number(project.id)) {
        throw new NotFoundError('Predecessor task not found in this project');
      }

      if (category === 'CROSS_TEAM') {
        if (!dependentTask.team?.id || !predecessorTask.team?.id) {
          throw new ValidationError(
            'CROSS_TEAM dependency requires both tasks to belong to teams'
          );
        }
        if (Number(dependentTask.team.id) === Number(predecessorTask.team.id)) {
          throw new ValidationError(
            'CROSS_TEAM dependency requires dependent and predecessor tasks to belong to different teams'
          );
        }
      }

      predecessorTaskId = Number(predecessorTask.id);
      dependencyUniqueKey = `${dependentTask.id}:${predecessorTask.id}:${relationshipType}`;
    }

    let createdDepId: number | null = null;
    try {
      await strapi.db.transaction(async ({ trx }: any) => {
        // Serialize dependency graph mutations per project to prevent concurrent cycle races
        await trx('projects').where({ id: project.id }).forUpdate();

        const existingDup = await trx('dependencies')
          .where({ dependency_unique_key: dependencyUniqueKey })
          .first();
        if (existingDup) {
          throwConflict(ctx, 'This dependency already exists');
        }

        if (category !== 'EXTERNAL' && predecessorTaskId !== null) {
          const edgeRows = await trx('dependencies as d')
            .join('dependencies_project_lnk as pl', 'pl.dependency_id', 'd.id')
            .join('dependencies_dependent_task_lnk as dl', 'dl.dependency_id', 'd.id')
            .join('dependencies_predecessor_task_lnk as prl', 'prl.dependency_id', 'd.id')
            .where('pl.project_id', project.id)
            .select(
              'dl.project_task_id as dependentTaskId',
              'prl.project_task_id as predecessorTaskId'
            );

          assertNoDependencyCycleFromEdges(
            edgeRows.map((e: any) => ({
              dependentTaskId: Number(e.dependentTaskId),
              predecessorTaskId: Number(e.predecessorTaskId),
            })),
            Number(dependentTask.id),
            predecessorTaskId
          );
        }

        const now = new Date();
        const depDocId = crypto.randomBytes(12).toString('hex');
        const [inserted] = await trx('dependencies')
          .insert({
            document_id: depDocId,
            category,
            relationship_type: relationshipType,
            status,
            description,
            external_title: externalTitle,
            external_owner: externalOwner,
            external_reference: externalReference,
            expected_date: expectedDate,
            dependency_unique_key: dependencyUniqueKey,
            created_at: now,
            updated_at: now,
            published_at: now,
          })
          .returning('id');

        const depId = typeof inserted === 'object' ? inserted.id : inserted;
        createdDepId = Number(depId);

        const linkInserts: Promise<any>[] = [
          trx('dependencies_company_lnk').insert({
            dependency_id: depId,
            company_id: company.id,
          }),
          trx('dependencies_project_lnk').insert({
            dependency_id: depId,
            project_id: project.id,
          }),
          trx('dependencies_dependent_task_lnk').insert({
            dependency_id: depId,
            project_task_id: dependentTask.id,
          }),
          trx('dependencies_created_by_membership_lnk').insert({
            dependency_id: depId,
            company_membership_id: actorMembership.id,
          }),
        ];
        if (predecessorTaskId !== null) {
          linkInserts.push(
            trx('dependencies_predecessor_task_lnk').insert({
              dependency_id: depId,
              project_task_id: predecessorTaskId,
            })
          );
        }
        await Promise.all(linkInserts);
      });

      const created = await strapi.db.query(DEPENDENCY_UID).findOne({
        where: { id: createdDepId },
        populate: {
          company: true,
          project: true,
          dependentTask: { populate: ['team'] },
          predecessorTask: { populate: ['team'] },
          createdByMembership: { populate: ['user'] },
        },
      });

      ctx.status = 201;
      ctx.body = {
        data: sanitizeDependency(created),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'This dependency already exists');
      }
      throw err;
    }
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(DEPENDENCY_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { project: { populate: { managers: true } } },
    });
    if (!existing) {
      throw new NotFoundError('Dependency not found');
    }
    assertCanManageProject(ctx.state.membership, existing.project);

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    assertOnlyAllowedKeys(
      body,
      ['status', 'description', 'expectedDate', 'externalTitle', 'externalOwner', 'externalReference'],
      'Invalid fields for dependency update'
    );

    const updateData: Record<string, any> = {};
    if (body.status !== undefined) {
      updateData.status = validateEnum(body.status, DEPENDENCY_STATUSES, 'status');
    }
    if (body.description !== undefined) {
      updateData.description =
        optionalNullableString(body.description, 'description', { maxLength: 2000 }) ?? null;
    }
    if (body.expectedDate !== undefined) {
      updateData.expectedDate = validateOptionalDate(body.expectedDate, 'expectedDate') ?? null;
    }
    if (body.externalTitle !== undefined) {
      updateData.externalTitle = requireNonEmptyString(body.externalTitle, 'externalTitle', {
        minLength: 2,
        maxLength: 200,
      });
    }
    if (body.externalOwner !== undefined) {
      updateData.externalOwner =
        optionalNullableString(body.externalOwner, 'externalOwner', { maxLength: 120 }) ?? null;
    }
    if (body.externalReference !== undefined) {
      updateData.externalReference =
        optionalNullableString(body.externalReference, 'externalReference', { maxLength: 200 }) ??
        null;
    }

    const updated = await strapi.documents(DEPENDENCY_UID).update({
      documentId: existing.documentId,
      data: updateData,
      populate: {
        company: true,
        project: true,
        dependentTask: { populate: { team: true } },
        predecessorTask: { populate: { team: true } },
        createdByMembership: { populate: { user: true } },
      },
    });

    ctx.body = {
      data: sanitizeDependency(updated),
    };
  },
};
