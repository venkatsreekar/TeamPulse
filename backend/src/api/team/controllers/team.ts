import { errors } from '@strapi/utils';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import {
  assertCanManageTeam,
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

const TEAM_UID = 'api::team.team';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const TEAM_STATUSES = ['ACTIVE', 'INACTIVE', 'ARCHIVED'] as const;

function sanitizeTeam(team: any) {
  if (!team || typeof team !== 'object') return null;
  return {
    documentId: team.documentId ?? null,
    name: String(team.name ?? ''),
    description: team.description ?? null,
    status: String(team.status ?? 'ACTIVE'),
    company: team.company ? sanitizeCompany(team.company) : null,
    members: Array.isArray(team.members) ? team.members.map(sanitizeCompanyMembership) : [],
    managers: Array.isArray(team.managers) ? team.managers.map(sanitizeCompanyMembership) : [],
    createdBy: team.createdByMembership ? sanitizeCompanyMembership(team.createdByMembership) : null,
    createdAt: team.createdAt ?? null,
    updatedAt: team.updatedAt ?? null,
  };
}

async function resolveCompanyMemberships(
  companyId: number,
  rawDocIds: unknown,
  allowedTypes: readonly ('PRIMARY_OWNER' | 'MANAGER' | 'RESOURCE')[],
  fieldName: string
): Promise<number[]> {
  if (rawDocIds === undefined) return [];
  if (!Array.isArray(rawDocIds)) {
    throw new ValidationError(`${fieldName} must be an array of membership documentIds`);
  }

  const uniqueDocIds = Array.from(
    new Set(rawDocIds.map((id) => String(id ?? '').trim()).filter(Boolean))
  );
  if (uniqueDocIds.length === 0) return [];

  const rows = await strapi.db.query(MEMBERSHIP_UID).findMany({
    where: {
      documentId: { $in: uniqueDocIds },
      company: { id: companyId },
    },
    populate: ['user'],
  });

  if (rows.length !== uniqueDocIds.length) {
    throw new NotFoundError(`One or more ${fieldName} do not belong to your company`);
  }

  for (const row of rows as any[]) {
    if (row.status !== 'ACTIVE' || row.user?.blocked) {
      throw new ValidationError(`Member "${row.displayName}" is inactive and cannot be assigned`);
    }
    if (!allowedTypes.includes(row.membershipType)) {
      throw new ValidationError(
        `Member "${row.displayName}" (${row.membershipType}) cannot be assigned to ${fieldName}`
      );
    }
  }

  return rows.map((r: any) => Number(r.id));
}

async function assertManagerCanAssignMembers(
  companyId: number,
  actorMembership: any,
  targetTeamId: number,
  memberIds: number[]
): Promise<{ status: number; message: string } | null> {
  if (actorMembership.membershipType !== 'MANAGER' || memberIds.length === 0) {
    return null;
  }

  const allTeams = await strapi.db.query(TEAM_UID).findMany({
    where: { company: { id: companyId }, status: { $ne: 'ARCHIVED' } },
    populate: { members: true, managers: true },
  });

  const memberSet = new Set(memberIds.map((id) => Number(id)));
  for (const t of allTeams as any[]) {
    if (Number(t.id) === Number(targetTeamId)) continue;
    const managesOtherTeam =
      Array.isArray(t.managers) &&
      t.managers.some((mg: any) => Number(mg.id) === Number(actorMembership.id));
    if (managesOtherTeam) continue;
    if (!Array.isArray(t.members)) continue;
    for (const m of t.members) {
      if (memberSet.has(Number(m.id))) {
        return {
          status: 403,
          message: `"${m.displayName || 'Resource'}" is already assigned to another team (${t.name}). Only the Primary Owner can move or share members across teams.`,
        };
      }
    }
  }

  return null;
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const { page, pageSize } = parsePagination(ctx.query);

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';
    const search = typeof ctx.query?.q === 'string' ? ctx.query.q.trim().toLowerCase() : '';

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (statusFilter) {
      where.status = validateEnum(statusFilter, TEAM_STATUSES, 'status');
    }

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      where.members = { id: actorMembership.id };
    } else if (actorMembership.membershipType === 'MANAGER') {
      where.managers = { id: actorMembership.id };
    }

    const rows = await strapi.db.query(TEAM_UID).findMany({
      where,
      populate: {
        company: true,
        members: { populate: ['user'] },
        managers: { populate: ['user'] },
        createdByMembership: { populate: ['user'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    const filtered = rows
      .map(sanitizeTeam)
      .filter((t: any): t is NonNullable<typeof t> => Boolean(t))
      .filter((t: any) => {
        if (!search) return true;
        return (
          t.name.toLowerCase().includes(search) ||
          String(t.description ?? '').toLowerCase().includes(search)
        );
      });

    const total = filtered.length;
    const start = (page - 1) * pageSize;

    ctx.body = {
      data: filtered.slice(start, start + pageSize),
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

    const team = await strapi.db.query(TEAM_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: {
        company: true,
        members: { populate: ['user'] },
        managers: { populate: ['user'] },
        createdByMembership: { populate: ['user'] },
      },
    });

    if (!team) {
      throw new NotFoundError('Team not found');
    }

    if (!isManagerPortalMembership(actorMembership.membershipType)) {
      const isMember = Array.isArray(team.members)
        ? team.members.some((m: any) => Number(m.id) === Number(actorMembership.id))
        : false;
      if (!isMember) {
        ctx.status = 403;
        ctx.body = {
          data: null,
          error: { status: 403, name: 'ForbiddenError', message: 'You can only view teams you belong to', details: {} },
        };
        return;
      }
    } else if (actorMembership.membershipType === 'MANAGER') {
      const isAssignedManager = Array.isArray(team.managers)
        ? team.managers.some((m: any) => Number(m.id) === Number(actorMembership.id))
        : false;
      if (!isAssignedManager) {
        ctx.status = 403;
        ctx.body = {
          data: null,
          error: { status: 403, name: 'ForbiddenError', message: 'You can only view teams you manage', details: {} },
        };
        return;
      }
    }

    ctx.body = {
      data: sanitizeTeam(team),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const body = unwrapBodyData(ctx);

    assertOnlyAllowedKeys(
      body,
      ['name', 'description', 'status', 'memberDocumentIds', 'managerDocumentIds'],
      'Invalid fields for team creation'
    );

    const name = requireNonEmptyString(body.name, 'name', { minLength: 2, maxLength: 100 });
    const nameKey = `${company.id}:${name.toLowerCase()}`;
    const description = optionalNullableString(body.description, 'description', { maxLength: 2000 }) ?? null;
    const status =
      body.status !== undefined ? validateEnum(body.status, TEAM_STATUSES, 'status') : 'ACTIVE';

    const existing = await strapi.db.query(TEAM_UID).findOne({
      where: { nameKey },
    });
    if (existing) {
      throwConflict(ctx, `A team named "${name}" already exists in your company`);
    }

    const memberIds = await resolveCompanyMemberships(
      Number(company.id),
      body.memberDocumentIds,
      ['RESOURCE'],
      'memberDocumentIds'
    );

    const managerIds =
      actorMembership.membershipType === 'MANAGER'
        ? [Number(actorMembership.id)]
        : body.managerDocumentIds !== undefined
          ? await resolveCompanyMemberships(
              Number(company.id),
              body.managerDocumentIds,
              ['PRIMARY_OWNER', 'MANAGER'],
              'managerDocumentIds'
            )
          : [Number(actorMembership.id)];

    try {
      const created = await strapi.documents(TEAM_UID).create({
        data: {
          name,
          nameKey,
          description,
          status,
          company: company.id,
          members: memberIds,
          managers: managerIds,
          createdByMembership: actorMembership.id,
        },
        populate: {
          company: true,
          members: { populate: { user: true } },
          managers: { populate: { user: true } },
          createdByMembership: { populate: { user: true } },
        },
      });

      ctx.status = 201;
      ctx.body = {
        data: sanitizeTeam(created),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, `A team named "${name}" already exists in your company`);
      }
      throw err;
    }
  },

  async update(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(TEAM_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { managers: true },
    });
    if (!existing) {
      throw new NotFoundError('Team not found');
    }
    assertCanManageTeam(actorMembership, existing);

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    assertOnlyAllowedKeys(
      body,
      ['name', 'description', 'status', 'memberDocumentIds', 'managerDocumentIds'],
      'Invalid fields for team update'
    );

    const updateData: Record<string, any> = {};

    if (body.name !== undefined) {
      const name = requireNonEmptyString(body.name, 'name', { minLength: 2, maxLength: 100 });
      updateData.name = name;
      updateData.nameKey = `${company.id}:${name.toLowerCase()}`;
    }
    if (body.description !== undefined) {
      updateData.description = optionalNullableString(body.description, 'description', { maxLength: 2000 }) ?? null;
    }
    if (body.status !== undefined) {
      updateData.status = validateEnum(body.status, TEAM_STATUSES, 'status');
    }
    if (body.memberDocumentIds !== undefined) {
      const nextMemberIds = await resolveCompanyMemberships(
        Number(company.id),
        body.memberDocumentIds,
        ['RESOURCE'],
        'memberDocumentIds'
      );
      const memberScopeErr = await assertManagerCanAssignMembers(
        Number(company.id),
        actorMembership,
        Number(existing.id),
        nextMemberIds
      );
      if (memberScopeErr) {
        ctx.status = memberScopeErr.status;
        ctx.body = {
          data: null,
          error: {
            status: memberScopeErr.status,
            name: 'ForbiddenError',
            message: memberScopeErr.message,
            details: {},
          },
        };
        return;
      }
      updateData.members = nextMemberIds;
    }
    if (body.managerDocumentIds !== undefined) {
      updateData.managers = await resolveCompanyMemberships(
        Number(company.id),
        body.managerDocumentIds,
        ['PRIMARY_OWNER', 'MANAGER'],
        'managerDocumentIds'
      );
    }

    try {
      const updated = await strapi.documents(TEAM_UID).update({
        documentId: existing.documentId,
        data: updateData,
        populate: {
          company: true,
          members: { populate: { user: true } },
          managers: { populate: { user: true } },
          createdByMembership: { populate: { user: true } },
        },
      });

      ctx.body = {
        data: sanitizeTeam(updated),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'A team with this name already exists in your company');
      }
      throw err;
    }
  },

  async archive(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(TEAM_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { managers: true },
    });
    if (!existing) {
      throw new NotFoundError('Team not found');
    }
    assertCanManageTeam(actorMembership, existing);

    const updated = await strapi.documents(TEAM_UID).update({
      documentId: existing.documentId,
      data: { status: 'ARCHIVED' },
      populate: {
        company: true,
        members: { populate: { user: true } },
        managers: { populate: { user: true } },
        createdByMembership: { populate: { user: true } },
      },
    });

    ctx.body = {
      data: sanitizeTeam(updated),
    };
  },

  async updateMembers(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(TEAM_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { managers: true },
    });
    if (!existing) {
      throw new NotFoundError('Team not found');
    }
    assertCanManageTeam(actorMembership, existing);

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(body, ['memberDocumentIds'], 'Only memberDocumentIds is allowed');

    const memberIds = await resolveCompanyMemberships(
      Number(company.id),
      body.memberDocumentIds ?? [],
      ['RESOURCE'],
      'memberDocumentIds'
    );

    const memberScopeErr = await assertManagerCanAssignMembers(
      Number(company.id),
      actorMembership,
      Number(existing.id),
      memberIds
    );
    if (memberScopeErr) {
      ctx.status = memberScopeErr.status;
      ctx.body = {
        data: null,
        error: {
          status: memberScopeErr.status,
          name: 'ForbiddenError',
          message: memberScopeErr.message,
          details: {},
        },
      };
      return;
    }

    const updated = await strapi.documents(TEAM_UID).update({
      documentId: existing.documentId,
      data: { members: memberIds },
      populate: {
        company: true,
        members: { populate: { user: true } },
        managers: { populate: { user: true } },
        createdByMembership: { populate: { user: true } },
      },
    });

    ctx.body = {
      data: sanitizeTeam(updated),
    };
  },

  async updateManagers(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const existing = await strapi.db.query(TEAM_UID).findOne({
      where: { documentId, company: { id: company.id } },
      populate: { managers: true },
    });
    if (!existing) {
      throw new NotFoundError('Team not found');
    }
    assertCanManageTeam(actorMembership, existing);

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(body, ['managerDocumentIds'], 'Only managerDocumentIds is allowed');

    const managerIds = await resolveCompanyMemberships(
      Number(company.id),
      body.managerDocumentIds ?? [],
      ['PRIMARY_OWNER', 'MANAGER'],
      'managerDocumentIds'
    );

    const updated = await strapi.documents(TEAM_UID).update({
      documentId: existing.documentId,
      data: { managers: managerIds },
      populate: {
        company: true,
        members: { populate: { user: true } },
        managers: { populate: { user: true } },
        createdByMembership: { populate: { user: true } },
      },
    });

    ctx.body = {
      data: sanitizeTeam(updated),
    };
  },
};
