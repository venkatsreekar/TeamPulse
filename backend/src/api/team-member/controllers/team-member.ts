import { errors } from '@strapi/utils';
import { ALL_APP_ROLE_NAMES, AppRoleName, requireActiveUser } from '../../../utils/roles';
import { sanitizeUser } from '../../../utils/sanitize';
import { findUserByIdOrDocumentId, provisionTeamMemberAccount } from '../../../utils/users';
import { parsePagination, unwrapBodyData, validateEnum } from '../../../utils/validation';

const { ValidationError, NotFoundError } = errors;

const USER_UID = 'plugin::users-permissions.user';
const ROLE_UID = 'plugin::users-permissions.role';

/**
 * Toggles a team member's `blocked` status and invalidates active refresh tokens on deactivation.
 */
async function setMemberBlockedStatus(ctx: any, nextBlocked: boolean) {
  const actor = requireActiveUser(ctx);

  const target = await findUserByIdOrDocumentId(strapi, ctx.params.id);
  if (!target || !ALL_APP_ROLE_NAMES.includes(target.role?.name as AppRoleName)) {
    throw new NotFoundError('Team member not found');
  }

  if (nextBlocked && Number(target.id) === Number(actor.id)) {
    throw new ValidationError('Admin cannot deactivate their own active account');
  }

  if (Boolean(target.blocked) !== nextBlocked) {
    await strapi.plugin('users-permissions').service('user').edit(target.id, {
      blocked: nextBlocked,
    });

    if (nextBlocked) {
      const sessionManager = (strapi as any).sessionManager;
      if (sessionManager && sessionManager.hasOrigin?.('users-permissions')) {
        await sessionManager('users-permissions').invalidateRefreshToken(String(target.id));
      }
    }
  }

  const updated = await findUserByIdOrDocumentId(strapi, target.id);
  ctx.body = {
    data: sanitizeUser(updated),
  };
}

export default {
  async find(ctx: any) {
    requireActiveUser(ctx);

    const { page, pageSize } = parsePagination(ctx.query);
    const activeOnly = String(ctx.query?.activeOnly ?? '').toLowerCase() === 'true';
    const roleFilter = typeof ctx.query?.role === 'string' ? ctx.query.role.trim() : '';
    const search = typeof ctx.query?.q === 'string' ? ctx.query.q.trim().toLowerCase() : '';

    const where: Record<string, any> = {
      role: {
        name: {
          $in: [...ALL_APP_ROLE_NAMES],
        },
      },
    };

    if (activeOnly) {
      where.blocked = false;
    }

    if (roleFilter) {
      if (!ALL_APP_ROLE_NAMES.includes(roleFilter as AppRoleName)) {
        throw new ValidationError(`role filter must be one of: ${ALL_APP_ROLE_NAMES.join(', ')}`);
      }
      where.role = { name: roleFilter };
    }

    const users = await strapi.db.query(USER_UID).findMany({
      where,
      populate: ['role', 'teamProfile'],
      orderBy: { id: 'asc' },
    });

    const sanitized = users
      .map((u: any) => sanitizeUser(u))
      .filter((u: any): u is NonNullable<typeof u> => Boolean(u))
      .filter((u: any) => {
        if (!search) {
          return true;
        }
        const haystacks = [
          u.email,
          u.teamProfile?.displayName ?? '',
          u.teamProfile?.designation ?? '',
          u.teamProfile?.department ?? '',
          u.role?.name ?? '',
        ];
        return haystacks.some((item) => item.toLowerCase().includes(search));
      });

    const total = sanitized.length;
    const start = (page - 1) * pageSize;
    const paged = sanitized.slice(start, start + pageSize);

    ctx.body = {
      data: paged,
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
    requireActiveUser(ctx);

    const user = await findUserByIdOrDocumentId(strapi, ctx.params.id);
    if (!user || !ALL_APP_ROLE_NAMES.includes(user.role?.name as AppRoleName)) {
      throw new NotFoundError('Team member not found');
    }

    ctx.body = {
      data: sanitizeUser(user),
    };
  },

  async create(ctx: any) {
    requireActiveUser(ctx);

    const body = unwrapBodyData(ctx);
    const fullUser = await provisionTeamMemberAccount(strapi, ctx, {
      displayName: body.displayName,
      email: body.email,
      password: body.initialPassword !== undefined ? body.initialPassword : body.password,
      passwordFieldName: 'initialPassword',
      designation: body.designation,
      department: body.department,
      roleName: body.role,
    });

    ctx.status = 201;
    ctx.body = {
      data: sanitizeUser(fullUser),
    };
  },

  async activate(ctx: any) {
    await setMemberBlockedStatus(ctx, false);
  },

  async deactivate(ctx: any) {
    await setMemberBlockedStatus(ctx, true);
  },

  async updateRole(ctx: any) {
    const actor = requireActiveUser(ctx);

    const target = await findUserByIdOrDocumentId(strapi, ctx.params.id);
    if (!target || !ALL_APP_ROLE_NAMES.includes(target.role?.name as AppRoleName)) {
      throw new NotFoundError('Team member not found');
    }

    const body = unwrapBodyData(ctx);
    const roleName = validateEnum(body.role, ALL_APP_ROLE_NAMES, 'role');

    if (Number(target.id) === Number(actor.id) && roleName !== 'Admin') {
      throw new ValidationError('Admin cannot remove their own Admin role');
    }

    const roleRecord = await strapi.db.query(ROLE_UID).findOne({
      where: { name: roleName },
    });
    if (!roleRecord) {
      throw new Error(`Application role "${roleName}" is not configured`);
    }

    await strapi.plugin('users-permissions').service('user').edit(target.id, {
      role: roleRecord.id,
    });

    const updated = await findUserByIdOrDocumentId(strapi, target.id);
    ctx.body = {
      data: sanitizeUser(updated),
    };
  },
};
