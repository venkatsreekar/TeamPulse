import { errors } from '@strapi/utils';
import { isUniqueConstraintError, throwConflict } from '../../utils/errors';
import { APP_ROLES } from '../../utils/roles';
import { sanitizeUser } from '../../utils/sanitize';
import { findUserByIdOrDocumentId } from '../../utils/users';
import {
  assertOnlyAllowedKeys,
  optionalNullableString,
  requireNonEmptyString,
  unwrapBodyData,
  validateEnum,
} from '../../utils/validation';

const { ForbiddenError, UnauthorizedError, ValidationError } = errors;

const USER_UID = 'plugin::users-permissions.user';
const ROLE_UID = 'plugin::users-permissions.role';
const TEAM_PROFILE_UID = 'api::team-profile.team-profile';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SELF_REGISTER_ROLES = [APP_ROLES.DEVELOPER, APP_ROLES.TESTER] as const;

export default (plugin: any) => {
  // 1. Add inverse 1-to-1 relation from User -> TeamProfile
  if (plugin?.contentTypes?.user?.schema?.attributes) {
    plugin.contentTypes.user.schema.attributes.teamProfile = {
      type: 'relation',
      relation: 'oneToOne',
      target: 'api::team-profile.team-profile',
      mappedBy: 'user',
    };
  }

  // 2. Wrap auth controller (factory function in Strapi 5 users-permissions)
  if (plugin?.controllers?.auth) {
    const originalAuth = plugin.controllers.auth;
    plugin.controllers.auth = (context: any) => {
      const controller = typeof originalAuth === 'function' ? originalAuth(context) : originalAuth;
      const originalCallback = controller.callback;

      controller.register = async (ctx: any) => {
        const body = unwrapBodyData(ctx);
        assertOnlyAllowedKeys(
          body,
          ['displayName', 'email', 'password', 'designation', 'department', 'role'],
          'Invalid registration fields'
        );

        const displayName = requireNonEmptyString(body.displayName, 'displayName', {
          minLength: 2,
          maxLength: 100,
        });
        const email = requireNonEmptyString(body.email, 'email', {
          minLength: 6,
          maxLength: 254,
        }).toLowerCase();

        if (!EMAIL_REGEX.test(email)) {
          throw new ValidationError('email must be a valid email address');
        }

        const password = requireNonEmptyString(body.password, 'password', {
          minLength: 6,
          maxLength: 128,
        });
        const roleName =
          body.role !== undefined
            ? validateEnum(body.role, SELF_REGISTER_ROLES, 'role')
            : APP_ROLES.DEVELOPER;
        const designation =
          optionalNullableString(body.designation, 'designation', { maxLength: 100 }) ||
          (roleName === APP_ROLES.TESTER ? 'QA Tester' : 'Software Engineer');
        const department =
          optionalNullableString(body.department, 'department', { maxLength: 100 }) ||
          'Engineering';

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
              password,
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
              strapi.log.error('Failed compensating cleanup for orphaned registered user', cleanupErr);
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
          user: sanitizeUser(fullUser),
        };
      };

      controller.callback = async (ctx: any) => {
        await originalCallback(ctx);

        if (ctx.body && typeof ctx.body === 'object' && ctx.body.user?.id) {
          const fullUser = await findUserByIdOrDocumentId(strapi, ctx.body.user.id);
          if (fullUser) {
            ctx.body = {
              ...ctx.body,
              user: sanitizeUser(fullUser),
            };
          }
        }
      };

      return controller;
    };
  }

  // 3. Sanitize /api/users/me and include role + teamProfile
  if (plugin?.controllers?.user) {
    const originalUser = plugin.controllers.user;
    const patchUserController = (controller: any) => {
      controller.me = async (ctx: any) => {
        const authUser = ctx.state?.user;
        if (!authUser?.id) {
          throw new UnauthorizedError('Authentication required');
        }
        if (authUser.blocked) {
          throw new ForbiddenError('Your account has been deactivated');
        }

        const fullUser = await findUserByIdOrDocumentId(strapi, authUser.id);
        if (!fullUser || fullUser.blocked) {
          throw new ForbiddenError('Your account is not active');
        }

        ctx.body = sanitizeUser(fullUser);
      };
      return controller;
    };

    if (typeof originalUser === 'function') {
      plugin.controllers.user = (context: any) => patchUserController(originalUser(context));
    } else {
      patchUserController(originalUser);
    }
  }

  return plugin;
};
