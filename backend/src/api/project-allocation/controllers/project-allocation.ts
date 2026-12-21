import crypto from 'crypto';
import { errors } from '@strapi/utils';
import {
  ALLOCATION_STATUSES,
  CAPACITY_COUNTED_STATUSES,
  computeOverlappingCapacity,
  intervalsOverlap,
  type AllocationStatus,
} from '../../../utils/allocation-capacity';
import {
  assertCanManageProject,
  assertCanManageResource,
  isManagerPortalMembership,
  sanitizeCompany,
  sanitizeCompanyMembership,
} from '../../../utils/tenancy';
import { clearCurrentFocusForAllocation } from '../../../utils/dependency-rules';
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

const ALLOCATION_UID = 'api::project-allocation.project-allocation';
const AUDIT_UID = 'api::allocation-override-audit.allocation-override-audit';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const PROJECT_UID = 'api::project.project';

function sanitizeAllocation(a: any) {
  if (!a || typeof a !== 'object') return null;
  return {
    documentId: a.documentId ?? null,
    responsibility: String(a.responsibility ?? ''),
    allocationPercent: Number(a.allocationPercent ?? 0),
    status: String(a.status ?? 'PLANNED') as AllocationStatus,
    plannedStartDate: a.plannedStartDate ?? null,
    plannedEndDate: a.plannedEndDate ?? null,
    actualStartDate: a.actualStartDate ?? null,
    actualEndDate: a.actualEndDate ?? null,
    notes: a.notes ?? null,
    company: a.company ? sanitizeCompany(a.company) : null,
    resourceMembership: a.resourceMembership ? sanitizeCompanyMembership(a.resourceMembership) : null,
    project: a.project
      ? {
          documentId: a.project.documentId,
          name: a.project.name,
          projectKey: a.project.projectKey,
          status: a.project.status,
          priority: a.project.priority,
        }
      : null,
    createdByMembership: a.createdByMembership
      ? sanitizeCompanyMembership(a.createdByMembership)
      : null,
    createdAt: a.createdAt ?? null,
    updatedAt: a.updatedAt ?? null,
  };
}

function parseAllocationPercent(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 100) {
    throw new ValidationError('allocationPercent must be an integer between 1 and 100');
  }
  return num;
}

function requireDate(raw: unknown, fieldName: string): string {
  const parsed = validateOptionalDate(raw, fieldName);
  if (!parsed) {
    throw new ValidationError(`${fieldName} is required (YYYY-MM-DD)`);
  }
  return parsed;
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const { page, pageSize } = parsePagination(ctx.query);

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';
    const resourceFilter =
      typeof ctx.query?.resourceDocumentId === 'string' ? ctx.query.resourceDocumentId.trim() : '';
    const projectFilter =
      typeof ctx.query?.projectDocumentId === 'string' ? ctx.query.projectDocumentId.trim() : '';

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (statusFilter) {
      where.status = validateEnum(statusFilter, ALLOCATION_STATUSES, 'status');
    }

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      where.resourceMembership = { id: actorMembership.id };
    } else if (resourceFilter) {
      where.resourceMembership = { documentId: resourceFilter };
    }

    if (projectFilter) {
      where.project = { documentId: projectFilter };
    }

    const rows = await strapi.db.query(ALLOCATION_UID).findMany({
      where,
      populate: {
        company: true,
        resourceMembership: { populate: ['user', 'company'] },
        project: true,
        createdByMembership: { populate: ['user'] },
      },
      orderBy: [{ plannedStartDate: 'desc' }, { createdAt: 'desc' }],
    });

    const total = rows.length;
    const start = (page - 1) * pageSize;

    ctx.body = {
      data: rows.slice(start, start + pageSize).map(sanitizeAllocation),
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

    const allocation = await strapi.db.query(ALLOCATION_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: {
        company: true,
        resourceMembership: { populate: ['user', 'company'] },
        project: true,
        createdByMembership: { populate: ['user'] },
      },
    });

    if (!allocation) {
      throw new NotFoundError('Project allocation not found');
    }

    if (
      !isManagerPortalMembership(actorMembership.membershipType) &&
      Number(allocation.resourceMembership?.id) !== Number(actorMembership.id)
    ) {
      throw new ForbiddenError('You can only view your own project allocations');
    }

    ctx.body = {
      data: sanitizeAllocation(allocation),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const body = unwrapBodyData(ctx);

    assertOnlyAllowedKeys(
      body,
      [
        'resourceDocumentId',
        'projectDocumentId',
        'responsibility',
        'allocationPercent',
        'status',
        'plannedStartDate',
        'plannedEndDate',
        'actualStartDate',
        'actualEndDate',
        'notes',
        'overrideCapacity',
        'overrideReason',
      ],
      'Invalid fields for project allocation'
    );

    const resourceDocId = requireNonEmptyString(body.resourceDocumentId, 'resourceDocumentId');
    const projectDocId = requireNonEmptyString(body.projectDocumentId, 'projectDocumentId');
    const responsibility = requireNonEmptyString(body.responsibility, 'responsibility', {
      minLength: 2,
      maxLength: 100,
    });
    const allocationPercent = parseAllocationPercent(body.allocationPercent);
    const status =
      body.status !== undefined
        ? validateEnum(body.status, ALLOCATION_STATUSES, 'status')
        : 'ACTIVE';
    const plannedStartDate = requireDate(body.plannedStartDate, 'plannedStartDate');
    const plannedEndDate = requireDate(body.plannedEndDate, 'plannedEndDate');
    if (plannedStartDate > plannedEndDate) {
      throw new ValidationError('plannedEndDate must be on or after plannedStartDate');
    }

    const actualStartDate = validateOptionalDate(body.actualStartDate, 'actualStartDate') ?? null;
    const actualEndDate = validateOptionalDate(body.actualEndDate, 'actualEndDate') ?? null;
    if (actualStartDate && actualEndDate && actualStartDate > actualEndDate) {
      throw new ValidationError('actualEndDate must be on or after actualStartDate');
    }

    const notes = optionalNullableString(body.notes, 'notes', { maxLength: 2000 }) ?? null;
    const overrideCapacity = Boolean(body.overrideCapacity);
    const overrideReason =
      optionalNullableString(body.overrideReason, 'overrideReason', { maxLength: 1000 }) ?? null;

    const [resource, project] = await Promise.all([
      strapi.db.query(MEMBERSHIP_UID).findOne({
        where: { documentId: resourceDocId, company: { id: company.id } },
        populate: ['user'],
      }),
      strapi.db.query(PROJECT_UID).findOne({
        where: { documentId: projectDocId, company: { id: company.id } },
        populate: { managers: true },
      }),
    ]);

    if (!resource) {
      throw new NotFoundError('Resource membership not found in your company');
    }
    if (resource.membershipType !== 'RESOURCE') {
      throw new ValidationError('Only RESOURCE memberships can receive project allocations');
    }
    if (resource.status !== 'ACTIVE' || resource.user?.blocked) {
      throw new ValidationError('Inactive Resource memberships cannot receive new allocations');
    }

    if (!project) {
      throw new NotFoundError('Project not found in your company');
    }
    try {
      assertCanManageProject(actorMembership, project);
    } catch (err: any) {
      ctx.status = 403;
      ctx.body = {
        error: {
          status: 403,
          name: 'ForbiddenError',
          message: err?.message || 'You can only allocate to projects assigned to you',
        },
      };
      return;
    }
    try {
      await assertCanManageResource(strapi, Number(company.id), actorMembership, Number(resource.id));
    } catch (err: any) {
      ctx.status = 403;
      ctx.body = {
        error: {
          status: 403,
          name: 'ForbiddenError',
          message: err?.message || 'You can only allocate resources belonging to teams you manage',
        },
      };
      return;
    }
    if (project.status === 'ARCHIVED') {
      throw new ValidationError('Cannot allocate Resources to an archived project');
    }

    let createdAllocationId: number | null = null;
    let overAllocationResponse: any = null;

    await strapi.db.transaction(async ({ trx }: any) => {
      // Lock the Resource's membership row to serialize concurrent capacity writes
      await trx('company_memberships').where({ id: resource.id }).forUpdate();

      const existingRows = await trx('project_allocations as pa')
        .join('project_allocations_resource_membership_lnk as rl', 'rl.project_allocation_id', 'pa.id')
        .join('project_allocations_project_lnk as pl', 'pl.project_allocation_id', 'pa.id')
        .join('projects as p', 'p.id', 'pl.project_id')
        .where('rl.company_membership_id', resource.id)
        .select(
          'pa.id',
          'pa.document_id as documentId',
          'pa.allocation_percent as allocationPercent',
          'pa.status',
          'pa.planned_start_date as plannedStartDate',
          'pa.planned_end_date as plannedEndDate',
          'pa.responsibility',
          'p.id as projectId',
          'p.document_id as projectDocumentId',
          'p.name as projectName',
          'p.project_key as projectKey'
        );

      const normalizedExisting = existingRows.map((r: any) => ({
        ...r,
        plannedStartDate:
          r.plannedStartDate instanceof Date
            ? r.plannedStartDate.toISOString().slice(0, 10)
            : String(r.plannedStartDate).slice(0, 10),
        plannedEndDate:
          r.plannedEndDate instanceof Date
            ? r.plannedEndDate.toISOString().slice(0, 10)
            : String(r.plannedEndDate).slice(0, 10),
      }));

      // Prevent duplicate overlapping allocation for the same Resource and Project
      if (CAPACITY_COUNTED_STATUSES.includes(status)) {
        const dupProjectOverlap = normalizedExisting.find(
          (r: any) =>
            Number(r.projectId) === Number(project.id) &&
            CAPACITY_COUNTED_STATUSES.includes(r.status) &&
            intervalsOverlap(r.plannedStartDate, r.plannedEndDate, plannedStartDate, plannedEndDate)
        );
        if (dupProjectOverlap) {
          overAllocationResponse = {
            status: 409,
            body: {
              error: `Resource already has an overlapping ${dupProjectOverlap.status} allocation on project ${project.projectKey}`,
              code: 'DUPLICATE_PROJECT_ALLOCATION',
            },
          };
          return;
        }
      }

      const cap = computeOverlappingCapacity(normalizedExisting, plannedStartDate, plannedEndDate);
      const countsTowardCapacity = CAPACITY_COUNTED_STATUSES.includes(status);
      const newTotalPercent = countsTowardCapacity
        ? cap.peakAllocatedPercent + allocationPercent
        : cap.peakAllocatedPercent;

      if (countsTowardCapacity && newTotalPercent > 100) {
        if (!overrideCapacity) {
          overAllocationResponse = {
            status: 409,
            body: {
              error: `Over-allocation warning: overlapping workload would reach ${newTotalPercent}% (limit 100%). Manager override with reason is required.`,
              code: 'OVER_ALLOCATION_REQUIRES_OVERRIDE',
              details: {
                previousTotalPercent: cap.peakAllocatedPercent,
                requestedPercent: allocationPercent,
                newTotalPercent,
                remainingCapacityPercent: cap.remainingCapacityPercent,
                overlappingAllocations: cap.overlappingAllocations,
              },
            },
          };
          return;
        }
        if (!overrideReason || overrideReason.length < 3) {
          throw new ValidationError('overrideReason (min 3 characters) is required to override capacity limit');
        }
      }

      const now = new Date();
      const allocDocId = crypto.randomBytes(12).toString('hex');
      const [inserted] = await trx('project_allocations')
        .insert({
          document_id: allocDocId,
          responsibility,
          allocation_percent: allocationPercent,
          status,
          planned_start_date: plannedStartDate,
          planned_end_date: plannedEndDate,
          actual_start_date: actualStartDate,
          actual_end_date: actualEndDate,
          notes,
          created_at: now,
          updated_at: now,
          published_at: now,
        })
        .returning('id');

      const allocId = typeof inserted === 'object' ? inserted.id : inserted;
      createdAllocationId = Number(allocId);

      await Promise.all([
        trx('project_allocations_company_lnk').insert({
          project_allocation_id: allocId,
          company_id: company.id,
        }),
        trx('project_allocations_resource_membership_lnk').insert({
          project_allocation_id: allocId,
          company_membership_id: resource.id,
        }),
        trx('project_allocations_project_lnk').insert({
          project_allocation_id: allocId,
          project_id: project.id,
        }),
        trx('project_allocations_created_by_membership_lnk').insert({
          project_allocation_id: allocId,
          company_membership_id: actorMembership.id,
        }),
      ]);

      if (countsTowardCapacity && newTotalPercent > 100 && overrideCapacity) {
        const auditDocId = crypto.randomBytes(12).toString('hex');
        const [auditInserted] = await trx('allocation_override_audits')
          .insert({
            document_id: auditDocId,
            override_reason: overrideReason,
            previous_total_percent: cap.peakAllocatedPercent,
            new_total_percent: newTotalPercent,
            allocation_percent_before: 0,
            allocation_percent_after: allocationPercent,
            overridden_at: now,
            created_at: now,
            updated_at: now,
            published_at: now,
          })
          .returning('id');

        const auditId = typeof auditInserted === 'object' ? auditInserted.id : auditInserted;
        await Promise.all([
          trx('allocation_override_audits_company_lnk').insert({
            allocation_override_audit_id: auditId,
            company_id: company.id,
          }),
          trx('allocation_override_audits_allocation_lnk').insert({
            allocation_override_audit_id: auditId,
            project_allocation_id: allocId,
          }),
          trx('allocation_override_audits_resource_membership_lnk').insert({
            allocation_override_audit_id: auditId,
            company_membership_id: resource.id,
          }),
          trx('allocation_override_audits_project_lnk').insert({
            allocation_override_audit_id: auditId,
            project_id: project.id,
          }),
          trx('allocation_override_audits_manager_membership_lnk').insert({
            allocation_override_audit_id: auditId,
            company_membership_id: actorMembership.id,
          }),
        ]);
      }
    });

    if (overAllocationResponse) {
      ctx.status = overAllocationResponse.status;
      ctx.body = overAllocationResponse.body;
      return;
    }

    const created = await strapi.db.query(ALLOCATION_UID).findOne({
      where: { id: createdAllocationId },
      populate: {
        company: true,
        resourceMembership: { populate: ['user', 'company'] },
        project: true,
        createdByMembership: { populate: ['user'] },
      },
    });

    ctx.status = 201;
    ctx.body = {
      data: sanitizeAllocation(created),
    };
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(ALLOCATION_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: {
        resourceMembership: true,
        project: { populate: { managers: true } },
      },
    });

    if (!existing) {
      throw new NotFoundError('Project allocation not found');
    }
    assertCanManageProject(actorMembership, existing.project);

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    assertOnlyAllowedKeys(
      body,
      [
        'responsibility',
        'allocationPercent',
        'status',
        'plannedStartDate',
        'plannedEndDate',
        'actualStartDate',
        'actualEndDate',
        'notes',
        'overrideCapacity',
        'overrideReason',
      ],
      'Invalid fields for project allocation update'
    );

    const nextResponsibility =
      body.responsibility !== undefined
        ? requireNonEmptyString(body.responsibility, 'responsibility', { minLength: 2, maxLength: 100 })
        : existing.responsibility;
    const nextPercent =
      body.allocationPercent !== undefined
        ? parseAllocationPercent(body.allocationPercent)
        : Number(existing.allocationPercent);
    const nextStatus =
      body.status !== undefined
        ? validateEnum(body.status, ALLOCATION_STATUSES, 'status')
        : (existing.status as AllocationStatus);
    const nextPlannedStart =
      body.plannedStartDate !== undefined
        ? requireDate(body.plannedStartDate, 'plannedStartDate')
        : String(existing.plannedStartDate).slice(0, 10);
    const nextPlannedEnd =
      body.plannedEndDate !== undefined
        ? requireDate(body.plannedEndDate, 'plannedEndDate')
        : String(existing.plannedEndDate).slice(0, 10);

    if (nextPlannedStart > nextPlannedEnd) {
      throw new ValidationError('plannedEndDate must be on or after plannedStartDate');
    }

    const nextActualStart =
      body.actualStartDate !== undefined
        ? validateOptionalDate(body.actualStartDate, 'actualStartDate') ?? null
        : existing.actualStartDate ?? null;
    const nextActualEnd =
      body.actualEndDate !== undefined
        ? validateOptionalDate(body.actualEndDate, 'actualEndDate') ?? null
        : existing.actualEndDate ?? null;
    if (nextActualStart && nextActualEnd && nextActualStart > nextActualEnd) {
      throw new ValidationError('actualEndDate must be on or after actualStartDate');
    }

    const nextNotes =
      body.notes !== undefined
        ? optionalNullableString(body.notes, 'notes', { maxLength: 2000 }) ?? null
        : existing.notes ?? null;

    const overrideCapacity = Boolean(body.overrideCapacity);
    const overrideReason =
      optionalNullableString(body.overrideReason, 'overrideReason', { maxLength: 1000 }) ?? null;

    let overAllocationResponse: any = null;

    await strapi.db.transaction(async ({ trx }: any) => {
      await trx('company_memberships').where({ id: existing.resourceMembership.id }).forUpdate();

      const existingRows = await trx('project_allocations as pa')
        .join('project_allocations_resource_membership_lnk as rl', 'rl.project_allocation_id', 'pa.id')
        .join('project_allocations_project_lnk as pl', 'pl.project_allocation_id', 'pa.id')
        .join('projects as p', 'p.id', 'pl.project_id')
        .where('rl.company_membership_id', existing.resourceMembership.id)
        .select(
          'pa.id',
          'pa.document_id as documentId',
          'pa.allocation_percent as allocationPercent',
          'pa.status',
          'pa.planned_start_date as plannedStartDate',
          'pa.planned_end_date as plannedEndDate',
          'pa.responsibility',
          'p.id as projectId',
          'p.document_id as projectDocumentId',
          'p.name as projectName',
          'p.project_key as projectKey'
        );

      const normalizedExisting = existingRows.map((r: any) => ({
        ...r,
        plannedStartDate:
          r.plannedStartDate instanceof Date
            ? r.plannedStartDate.toISOString().slice(0, 10)
            : String(r.plannedStartDate).slice(0, 10),
        plannedEndDate:
          r.plannedEndDate instanceof Date
            ? r.plannedEndDate.toISOString().slice(0, 10)
            : String(r.plannedEndDate).slice(0, 10),
      }));

      const cap = computeOverlappingCapacity(
        normalizedExisting,
        nextPlannedStart,
        nextPlannedEnd,
        Number(existing.id)
      );
      const countsTowardCapacity = CAPACITY_COUNTED_STATUSES.includes(nextStatus);
      const newTotalPercent = countsTowardCapacity
        ? cap.peakAllocatedPercent + nextPercent
        : cap.peakAllocatedPercent;

      if (countsTowardCapacity && newTotalPercent > 100) {
        if (!overrideCapacity) {
          overAllocationResponse = {
            status: 409,
            body: {
              error: `Over-allocation warning: overlapping workload would reach ${newTotalPercent}% (limit 100%). Manager override with reason is required.`,
              code: 'OVER_ALLOCATION_REQUIRES_OVERRIDE',
              details: {
                previousTotalPercent: cap.peakAllocatedPercent,
                requestedPercent: nextPercent,
                newTotalPercent,
                remainingCapacityPercent: cap.remainingCapacityPercent,
                overlappingAllocations: cap.overlappingAllocations,
              },
            },
          };
          return;
        }
        if (!overrideReason || overrideReason.length < 3) {
          throw new ValidationError('overrideReason (min 3 characters) is required to override capacity limit');
        }
      }

      const now = new Date();
      await trx('project_allocations')
        .where({ id: existing.id })
        .update({
          responsibility: nextResponsibility,
          allocation_percent: nextPercent,
          status: nextStatus,
          planned_start_date: nextPlannedStart,
          planned_end_date: nextPlannedEnd,
          actual_start_date: nextActualStart,
          actual_end_date: nextActualEnd,
          notes: nextNotes,
          updated_at: now,
        });

      if (countsTowardCapacity && newTotalPercent > 100 && overrideCapacity) {
        const auditDocId = crypto.randomBytes(12).toString('hex');
        const [auditInserted] = await trx('allocation_override_audits')
          .insert({
            document_id: auditDocId,
            override_reason: overrideReason,
            previous_total_percent: cap.peakAllocatedPercent,
            new_total_percent: newTotalPercent,
            allocation_percent_before: Number(existing.allocationPercent),
            allocation_percent_after: nextPercent,
            overridden_at: now,
            created_at: now,
            updated_at: now,
            published_at: now,
          })
          .returning('id');

        const auditId = typeof auditInserted === 'object' ? auditInserted.id : auditInserted;
        await Promise.all([
          trx('allocation_override_audits_company_lnk').insert({
            allocation_override_audit_id: auditId,
            company_id: company.id,
          }),
          trx('allocation_override_audits_allocation_lnk').insert({
            allocation_override_audit_id: auditId,
            project_allocation_id: existing.id,
          }),
          trx('allocation_override_audits_resource_membership_lnk').insert({
            allocation_override_audit_id: auditId,
            company_membership_id: existing.resourceMembership.id,
          }),
          trx('allocation_override_audits_project_lnk').insert({
            allocation_override_audit_id: auditId,
            project_id: existing.project.id,
          }),
          trx('allocation_override_audits_manager_membership_lnk').insert({
            allocation_override_audit_id: auditId,
            company_membership_id: actorMembership.id,
          }),
        ]);
      }
    });

    if (overAllocationResponse) {
      ctx.status = overAllocationResponse.status;
      ctx.body = overAllocationResponse.body;
      return;
    }

    const updated = await strapi.db.query(ALLOCATION_UID).findOne({
      where: { id: existing.id },
      populate: {
        company: true,
        resourceMembership: { populate: ['user', 'company'] },
        project: true,
        createdByMembership: { populate: ['user'] },
      },
    });

    if (nextStatus === 'CANCELLED' || nextStatus === 'COMPLETED') {
      await clearCurrentFocusForAllocation(strapi, Number(existing.id));
    }

    ctx.body = {
      data: sanitizeAllocation(updated),
    };
  },

  async cancel(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(ALLOCATION_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { project: { populate: { managers: true } } },
    });
    if (!existing) {
      throw new NotFoundError('Project allocation not found');
    }
    assertCanManageProject(actorMembership, existing.project);

    const updated = await strapi.documents(ALLOCATION_UID).update({
      documentId: existing.documentId,
      data: { status: 'CANCELLED' },
      populate: {
        company: true,
        resourceMembership: { populate: { user: true, company: true } },
        project: true,
        createdByMembership: { populate: { user: true } },
      },
    });

    await clearCurrentFocusForAllocation(strapi, Number(existing.id));

    ctx.body = {
      data: sanitizeAllocation(updated),
    };
  },

  async overrideAudits(ctx: any) {
    const company = ctx.state.company;
    const resourceFilter =
      typeof ctx.query?.resourceDocumentId === 'string' ? ctx.query.resourceDocumentId.trim() : '';

    const where: Record<string, any> = {
      company: { id: company.id },
    };
    if (resourceFilter) {
      where.resourceMembership = { documentId: resourceFilter };
    }

    const rows = await strapi.db.query(AUDIT_UID).findMany({
      where,
      populate: {
        resourceMembership: { populate: ['user'] },
        project: true,
        managerMembership: { populate: ['user'] },
        allocation: true,
      },
      orderBy: { overriddenAt: 'desc' },
      limit: 100,
    });

    ctx.body = {
      data: (rows as any[]).map((aud) => ({
        documentId: aud.documentId,
        overrideReason: aud.overrideReason,
        previousTotalPercent: aud.previousTotalPercent,
        newTotalPercent: aud.newTotalPercent,
        allocationPercentBefore: aud.allocationPercentBefore,
        allocationPercentAfter: aud.allocationPercentAfter,
        overriddenAt: aud.overriddenAt,
        resource: aud.resourceMembership
          ? sanitizeCompanyMembership(aud.resourceMembership)
          : null,
        manager: aud.managerMembership
          ? sanitizeCompanyMembership(aud.managerMembership)
          : null,
        project: aud.project
          ? {
              documentId: aud.project.documentId,
              name: aud.project.name,
              projectKey: aud.project.projectKey,
            }
          : null,
        allocationDocumentId: aud.allocation?.documentId ?? null,
      })),
    };
  },
};
