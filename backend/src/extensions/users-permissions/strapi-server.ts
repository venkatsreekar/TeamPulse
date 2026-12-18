import { errors } from '@strapi/utils';
import {
  assertPortalAccess,
  findMembershipForUser,
  invalidateUserRefreshTokens,
  PORTAL_TYPES,
  type PortalType,
  resolveAuthenticatedTenantContext,
  sanitizeV2SessionUser,
} from '../../utils/tenancy';
import { findUserByIdOrDocumentId } from '../../utils/users';
import { unwrapBodyData } from '../../utils/validation';

const { ForbiddenError, UnauthorizedError, ValidationError } = errors;

export default (plugin: any) => {
  // 1. Add inverse 1-to-1 relations on User
  if (plugin?.contentTypes?.user?.schema?.attributes) {
    plugin.contentTypes.user.schema.attributes.teamProfile = {
      type: 'relation',
      relation: 'oneToOne',
      target: 'api::team-profile.team-profile',
      mappedBy: 'user',
    };
    plugin.contentTypes.user.schema.attributes.companyMembership = {
      type: 'relation',
      relation: 'oneToOne',
      target: 'api::company-membership.company-membership',
      mappedBy: 'user',
    };
  }

  // 2. Wrap auth controller (factory function in Strapi 5 users-permissions)
  if (plugin?.controllers?.auth) {
    const originalAuth = plugin.controllers.auth;
    plugin.controllers.auth = (context: any) => {
      const controller = typeof originalAuth === 'function' ? originalAuth(context) : originalAuth;
      const originalCallback = controller.callback;

      controller.register = async () => {
        throw new ForbiddenError(
          'Open self-registration is disabled. Use Manager company onboarding or a Resource company invitation.'
        );
      };

      controller.callback = async (ctx: any) => {
        const body = unwrapBodyData(ctx);
        const rawPortal = typeof body.portal === 'string' ? body.portal.trim().toLowerCase() : '';
        if (!PORTAL_TYPES.includes(rawPortal as PortalType)) {
          throw new ValidationError('portal must be "manager" or "resource"');
        }
        const portal = rawPortal as PortalType;

        await originalCallback(ctx);

        if (ctx.body && typeof ctx.body === 'object' && ctx.body.user?.id) {
          const userId = Number(ctx.body.user.id);
          const [fullUser, membership] = await Promise.all([
            findUserByIdOrDocumentId(strapi, userId),
            findMembershipForUser(strapi, userId),
          ]);

          if (!fullUser || fullUser.blocked) {
            await invalidateUserRefreshTokens(strapi, userId);
            ctx.body = null;
            throw new ForbiddenError('Your account has been deactivated');
          }

          if (!membership || membership.status !== 'ACTIVE') {
            await invalidateUserRefreshTokens(strapi, userId);
            ctx.body = null;
            throw new ForbiddenError('Your company membership is inactive or missing');
          }

          if (!membership.company || membership.company.status === 'INACTIVE') {
            await invalidateUserRefreshTokens(strapi, userId);
            ctx.body = null;
            throw new ForbiddenError('Your company workspace is inactive');
          }

          if (
            membership.company.status === 'PENDING_ACTIVATION' &&
            membership.membershipType !== 'PRIMARY_OWNER'
          ) {
            await invalidateUserRefreshTokens(strapi, userId);
            ctx.body = null;
            throw new ForbiddenError('Your company workspace is pending activation by the Primary Owner');
          }

          try {
            assertPortalAccess(membership.membershipType, portal);
          } catch (err) {
            await invalidateUserRefreshTokens(strapi, userId);
            ctx.body = null;
            throw err;
          }

          ctx.body = {
            ...ctx.body,
            user: sanitizeV2SessionUser(fullUser, membership),
          };
        }
      };

      return controller;
    };
  }

  // 3. Sanitize /api/users/me with active tenant & membership verification
  if (plugin?.controllers?.user) {
    const originalUser = plugin.controllers.user;
    const patchUserController = (controller: any) => {
      controller.me = async (ctx: any) => {
        if (!ctx.state?.user?.id) {
          throw new UnauthorizedError('Authentication required');
        }
        const { user, membership, company } = await resolveAuthenticatedTenantContext(strapi, ctx, {
          allowPendingActivation: true,
        });
        if (
          company.status === 'PENDING_ACTIVATION' &&
          membership.membershipType !== 'PRIMARY_OWNER'
        ) {
          throw new ForbiddenError('Your company workspace is pending activation by the Primary Owner');
        }
        ctx.body = sanitizeV2SessionUser(user, membership);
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
