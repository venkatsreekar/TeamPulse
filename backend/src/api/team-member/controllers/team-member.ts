import { errors } from '@strapi/utils';
import { ALL_APP_ROLE_NAMES, AppRoleName, requireActiveUser } from '../../../utils/roles';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import { sanitizeUser } from '../../../utils/sanitize';
import { findUserByIdOrDocumentId } from '../../../utils/users';
import { parsePagination, requireNonEmptyString, unwrapBodyData, validateEnum } from '../../../utils/validation';

const { ValidationError, NotFoundError } = errors;

const USER_UID = 'plugin::users-permissions.user';
const ROLE_UID = 'plugin::users-permissions.role';
const TEAM_PROFILE_UID = 'api::team-profile.team-profile';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
    const displayName = requireNonEmptyString(body.displayName, 'displayName', { minLength: 2, maxLength: 100 });
    const rawEmail = requireNonEmptyString(body.email, 'email', { minLength: 6, maxLength: 254 });
    const email = rawEmail.toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
      throw new ValidationError('email must be a valid email address');
    }

    const rawPassword = body.initialPassword !== undefined ? body.initialPassword : body.password;
    const initialPassword = requireNonEmptyString(rawPassword, 'initialPassword', {
      minLength: 6,
      maxLength: 128,
    });

    const designation = requireNonEmptyString(body.designation, 'designation', {
      minLength: 2,
      maxLength: 100,
    });
    const department = requireNonEmptyString(body.department, 'department', {
      minLength: 2,
      maxLength: 100,
    });
    const roleName = validateEnum(body.role, ALL_APP_ROLE_NAMES, 'role');

    const roleRecord = await strapi.db.query(ROLE_UID).findOne({
      where: { name: roleName },
    });
    if (!roleRecord) {
      throw new Error(`Application role "${roleName}" is not configured`);
    }

    const existingUser = await strapi.db.query(USER_UID).findOne({
      where: {
        $or: [{ email }, { username: email }],
      },
    });
    if (existingUser) {
      throwConflict(ctx, 'An account with this email already exists');
    }

    let createdUser: any = null;
    try {
      await strapi.db.transaction(async () => {
        createdUser = await strapi.plugin('users-permissions').service('user').add({
          username: email,
          email,
          password: initialPassword,
          confirmed: true,
          blocked: false,
          provider: 'local',
          role: roleRecord.id,
        });

        await strapi.documents(TEAM_PROFILE_UID).create({
          data: {
            displayName,
            designation,
            department,
            user: createdUser.id,
          },
        });
      });
    } catch (err) {
      // Compensating cleanup in case user.add ran outside the experimental transaction scope
      if (createdUser?.id) {
        try {
          const stillExists = await strapi.db.query(USER_UID).findOne({
            where: { id: createdUser.id },
            populate: ['teamProfile'],
          });
          if (stillExists && !stillExists.teamProfile) {
            await strapi.plugin('users-permissions').service('user').remove({ id: createdUser.id });
          }
        } catch (cleanupErr) {
          strapi.log.error('Failed compensating cleanup for orphaned user', cleanupErr);
        }
      }

      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'An account with this email already exists');
      }
      throw err;
    }

    const fullUser = await findUserByIdOrDocumentId(strapi, createdUser.id);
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
