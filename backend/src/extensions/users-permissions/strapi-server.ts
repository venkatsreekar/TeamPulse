import { errors } from '@strapi/utils';
import { APP_ROLES } from '../../utils/roles';
import { sanitizeUser } from '../../utils/sanitize';
import { findUserByIdOrDocumentId, provisionTeamMemberAccount } from '../../utils/users';
import { unwrapBodyData } from '../../utils/validation';

const { ForbiddenError, UnauthorizedError } = errors;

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
        // Self-signup always assigns Developer role; Admin can adjust roles or status later.
        const fullUser = await provisionTeamMemberAccount(strapi, ctx, {
          displayName: body.displayName ?? body.name,
          email: body.email,
          password: body.password,
          designation: body.designation,
          department: body.department,
          roleName: APP_ROLES.DEVELOPER,
          defaultDesignation: 'Software Developer',
          defaultDepartment: 'Engineering',
        });

        const jwt = strapi.plugin('users-permissions').service('jwt').issue({
          id: fullUser.id,
        });

        ctx.status = 201;
        ctx.body = {
          jwt,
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
