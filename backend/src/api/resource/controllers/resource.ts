import { errors } from '@strapi/utils';
import { buildResourceAvailabilitySummary, type AllocationIntervalLike } from '../../../utils/allocation-capacity';
import { MEMBERSHIP_STATUSES, sanitizeCompanyMembership } from '../../../utils/tenancy';
import { parsePagination, validateEnum } from '../../../utils/validation';

const { NotFoundError } = errors;

const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const TEAM_UID = 'api::team.team';
const ALLOCATION_UID = 'api::project-allocation.project-allocation';
const AUDIT_UID = 'api::allocation-override-audit.allocation-override-audit';

function toIntervalLike(a: any): AllocationIntervalLike {
  return {
    id: Number(a.id),
    documentId: a.documentId,
    projectId: a.project?.id ? Number(a.project.id) : undefined,
    projectDocumentId: a.project?.documentId ?? null,
    projectName: a.project?.name ?? null,
    projectKey: a.project?.projectKey ?? null,
    responsibility: a.responsibility,
    allocationPercent: Number(a.allocationPercent),
    status: String(a.status),
    plannedStartDate: String(a.plannedStartDate),
    plannedEndDate: String(a.plannedEndDate),
  };
}

function sanitizeAllocationForResource(a: any) {
  return {
    documentId: a.documentId,
    responsibility: a.responsibility,
    allocationPercent: Number(a.allocationPercent),
    status: a.status,
    plannedStartDate: a.plannedStartDate,
    plannedEndDate: a.plannedEndDate,
    actualStartDate: a.actualStartDate ?? null,
    actualEndDate: a.actualEndDate ?? null,
    notes: a.notes ?? null,
    project: a.project
      ? {
          documentId: a.project.documentId,
          name: a.project.name,
          projectKey: a.project.projectKey,
          status: a.project.status,
          priority: a.project.priority,
        }
      : null,
    createdAt: a.createdAt ?? null,
    updatedAt: a.updatedAt ?? null,
  };
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const { page, pageSize } = parsePagination(ctx.query);

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';
    const search = typeof ctx.query?.q === 'string' ? ctx.query.q.trim().toLowerCase() : '';

    const where: Record<string, any> = {
      company: { id: company.id },
      membershipType: 'RESOURCE',
    };

    if (statusFilter) {
      where.status = validateEnum(statusFilter, MEMBERSHIP_STATUSES, 'status');
    }

    const [resources, allAllocations, allTeams] = await Promise.all([
      strapi.db.query(MEMBERSHIP_UID).findMany({
        where,
        populate: ['company', 'user'],
        orderBy: { displayName: 'asc' },
      }),
      strapi.db.query(ALLOCATION_UID).findMany({
        where: { company: { id: company.id } },
        populate: ['resourceMembership', 'project'],
      }),
      strapi.db.query(TEAM_UID).findMany({
        where: { company: { id: company.id } },
        populate: ['members'],
      }),
    ]);

    const allocsByResource = new Map<number, any[]>();
    for (const a of allAllocations as any[]) {
      const rId = Number(a.resourceMembership?.id);
      if (!rId) continue;
      const list = allocsByResource.get(rId) ?? [];
      list.push(a);
      allocsByResource.set(rId, list);
    }

    const teamsByResource = new Map<number, Array<{ documentId: string; name: string; status: string }>>();
    for (const t of allTeams as any[]) {
      if (!Array.isArray(t.members)) continue;
      for (const m of t.members) {
        const mId = Number(m.id);
        const list = teamsByResource.get(mId) ?? [];
        list.push({ documentId: t.documentId, name: t.name, status: t.status });
        teamsByResource.set(mId, list);
      }
    }

    const enriched = (resources as any[])
      .filter((r) => {
        if (!search) return true;
        return [
          r.displayName ?? '',
          r.user?.email ?? '',
          r.designation ?? '',
          r.department ?? '',
        ].some((v) => String(v).toLowerCase().includes(search));
      })
      .map((r) => {
        const rAllocs = allocsByResource.get(Number(r.id)) ?? [];
        const availability = buildResourceAvailabilitySummary(rAllocs.map(toIntervalLike));
        return {
          ...sanitizeCompanyMembership(r),
          teams: teamsByResource.get(Number(r.id)) ?? [],
          availability,
        };
      });

    const total = enriched.length;
    const start = (page - 1) * pageSize;

    ctx.body = {
      data: enriched.slice(start, start + pageSize),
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
    const documentId = String(ctx.params.documentId || '').trim();

    const resource = await strapi.db.query(MEMBERSHIP_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
        membershipType: 'RESOURCE',
      },
      populate: ['company', 'user'],
    });

    if (!resource) {
      throw new NotFoundError('Resource not found');
    }

    const [allocations, teams, audits] = await Promise.all([
      strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: resource.id },
        },
        populate: ['project'],
        orderBy: { plannedStartDate: 'desc' },
      }),
      strapi.db.query(TEAM_UID).findMany({
        where: {
          company: { id: company.id },
          members: { id: resource.id },
        },
      }),
      strapi.db.query(AUDIT_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: resource.id },
        },
        populate: {
          project: true,
          managerMembership: { populate: ['user'] },
        },
        orderBy: { overriddenAt: 'desc' },
      }),
    ]);

    const availability = buildResourceAvailabilitySummary((allocations as any[]).map(toIntervalLike));

    ctx.body = {
      data: {
        ...sanitizeCompanyMembership(resource),
        teams: (teams as any[]).map((t) => ({
          documentId: t.documentId,
          name: t.name,
          status: t.status,
        })),
        availability,
        allocations: (allocations as any[]).map(sanitizeAllocationForResource),
        overrideAudits: (audits as any[]).map((aud) => ({
          documentId: aud.documentId,
          overrideReason: aud.overrideReason,
          previousTotalPercent: aud.previousTotalPercent,
          newTotalPercent: aud.newTotalPercent,
          allocationPercentBefore: aud.allocationPercentBefore,
          allocationPercentAfter: aud.allocationPercentAfter,
          overriddenAt: aud.overriddenAt,
          project: aud.project
            ? {
                documentId: aud.project.documentId,
                name: aud.project.name,
                projectKey: aud.project.projectKey,
              }
            : null,
          manager: aud.managerMembership
            ? sanitizeCompanyMembership(aud.managerMembership)
            : null,
        })),
      },
    };
  },

  async me(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;

    const [fullMembership, allocations, teams] = await Promise.all([
      strapi.db.query(MEMBERSHIP_UID).findOne({
        where: { id: actorMembership.id, company: { id: company.id } },
        populate: ['company', 'user'],
      }),
      strapi.db.query(ALLOCATION_UID).findMany({
        where: {
          company: { id: company.id },
          resourceMembership: { id: actorMembership.id },
        },
        populate: ['project'],
        orderBy: { plannedStartDate: 'desc' },
      }),
      strapi.db.query(TEAM_UID).findMany({
        where: {
          company: { id: company.id },
          members: { id: actorMembership.id },
        },
      }),
    ]);

    const availability = buildResourceAvailabilitySummary((allocations as any[]).map(toIntervalLike));

    ctx.body = {
      data: {
        ...sanitizeCompanyMembership(fullMembership),
        teams: (teams as any[]).map((t) => ({
          documentId: t.documentId,
          name: t.name,
          status: t.status,
        })),
        availability,
        allocations: (allocations as any[]).map(sanitizeAllocationForResource),
      },
    };
  },
};
