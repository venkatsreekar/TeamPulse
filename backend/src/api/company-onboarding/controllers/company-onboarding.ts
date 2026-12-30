import { errors } from '@strapi/utils';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import {
  hashInviteToken,
  type InvitableRole,
  normalizeCompanySlug,
  sanitizeCompany,
  sanitizeCompanyMembership,
  sanitizeV2SessionUser,
} from '../../../utils/tenancy';
import {
  assertOnlyAllowedKeys,
  optionalNullableString,
  requireNonEmptyString,
  unwrapBodyData,
} from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const USER_UID = 'plugin::users-permissions.user';
const ROLE_UID = 'plugin::users-permissions.role';
const COMPANY_UID = 'api::company.company';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const INVITATION_UID = 'api::company-invitation.company-invitation';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function acceptInvitedSignup(ctx: any, expectedRole: InvitableRole) {
  const body = unwrapBodyData(ctx);
  assertOnlyAllowedKeys(
    body,
    ['token', 'displayName', 'email', 'password', 'designation', 'department'],
    'Invalid fields for invitation signup'
  );

  const rawToken = requireNonEmptyString(body.token, 'token', { minLength: 10, maxLength: 256 });
  const displayName = requireNonEmptyString(body.displayName, 'displayName', {
    minLength: 2,
    maxLength: 100,
  });
  const email = requireNonEmptyString(body.email, 'email', { maxLength: 150 }).toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw new ValidationError('Please provide a valid email address');
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 6) {
    throw new ValidationError('password must be at least 6 characters');
  }

  const tokenHash = hashInviteToken(rawToken);
  const invitation = await strapi.db.query(INVITATION_UID).findOne({
    where: { tokenHash },
    populate: ['company'],
  });

  if (!invitation) {
    throw new NotFoundError('Invalid or unknown invitation token');
  }

  if (invitation.status !== 'PENDING') {
    throw new ValidationError(`This invitation has already been ${String(invitation.status).toLowerCase()}`);
  }

  if (new Date(invitation.expiresAt).getTime() <= Date.now()) {
    await strapi.documents(INVITATION_UID).update({
      documentId: invitation.documentId,
      data: { status: 'EXPIRED' },
    });
    throw new ValidationError('This invitation has expired');
  }

  if (!invitation.company || invitation.company.status !== 'ACTIVE') {
    throw new ForbiddenError('The inviting company workspace is inactive');
  }

  if (invitation.invitedRole !== expectedRole) {
    throw new ForbiddenError(`This invitation is for a ${invitation.invitedRole} account, not ${expectedRole}`);
  }

  if (String(invitation.email).toLowerCase() !== email) {
    throw new ForbiddenError('Email address does not match the invitation');
  }

  const existingUser = await strapi.db.query(USER_UID).findOne({
    where: { email },
  });
  if (existingUser) {
    throwConflict(ctx, `An account with email ${email} already exists`);
  }

  const roleName = 'Resource';
  const roleRecord = await strapi.db.query(ROLE_UID).findOne({
    where: { name: roleName },
  });
  if (!roleRecord) {
    throw new Error(`Application role "${roleName}" is not configured`);
  }

  const designation =
    optionalNullableString(body.designation, 'designation', { maxLength: 100 }) ??
    invitation.designation ??
    'Team Resource';
  const department =
    optionalNullableString(body.department, 'department', { maxLength: 100 }) ??
    invitation.department ??
    'Engineering';

  let createdUser: any = null;
  let createdMembership: any = null;

  try {
    createdUser = await strapi.plugin('users-permissions').service('user').add({
      username: email,
      email,
      password,
      confirmed: true,
      blocked: false,
      provider: 'local',
      role: roleRecord.id,
    });

    createdMembership = await strapi.documents(MEMBERSHIP_UID).create({
      data: {
        user: createdUser.id,
        company: invitation.company.id,
        membershipType: expectedRole,
        status: 'ACTIVE',
        displayName,
        designation,
        department,
        primaryOwnerCompanyKey: null,
      },
      populate: {
        company: true,
        user: true,
      },
    });

    await strapi.documents(INVITATION_UID).update({
      documentId: invitation.documentId,
      data: {
        status: 'ACCEPTED',
        acceptedAt: new Date().toISOString(),
        acceptedBy: createdUser.id,
      },
    });

    const fullUser = await strapi.db.query(USER_UID).findOne({
      where: { id: createdUser.id },
      populate: ['role'],
    });

    ctx.status = 201;
    ctx.body = {
      user: sanitizeV2SessionUser(fullUser, createdMembership),
      company: sanitizeCompany(invitation.company),
      membership: sanitizeCompanyMembership(createdMembership),
    };
  } catch (err) {
    if (createdMembership?.documentId) {
      await strapi.documents(MEMBERSHIP_UID).delete({ documentId: createdMembership.documentId }).catch(() => {});
    }
    if (createdUser?.id) {
      await strapi.plugin('users-permissions').service('user').remove({ id: createdUser.id }).catch(() => {});
    }
    if (isUniqueConstraintError(err)) {
      throwConflict(ctx, 'Account or membership already exists');
    }
    throw err;
  }
}

export default {
  async managerSignup(ctx: any) {
    ctx.status = 410;
    ctx.body = {
      data: null,
      error: {
        status: 410,
        name: 'GoneError',
        message: 'Company creation is disabled. This is a single internal team workspace.',
        details: {},
      },
    };
  },

  async resourceSignup(ctx: any) {
    return acceptInvitedSignup(ctx, 'RESOURCE');
  },

  async managerInviteSignup(ctx: any) {
    ctx.status = 410;
    ctx.body = {
      data: null,
      error: {
        status: 410,
        name: 'GoneError',
        message: 'Manager invitations are disabled. Each workspace supports exactly one Manager.',
      },
    };
  },

  async selectPlan(ctx: any) {
    ctx.status = 410;
    ctx.body = {
      data: null,
      error: {
        status: 410,
        name: 'GoneError',
        message: 'Subscriptions have been retired. Workspaces are active immediately without a plan.',
      },
    };
  },

  async checkout(ctx: any) {
    ctx.status = 410;
    ctx.body = {
      data: null,
      error: {
        status: 410,
        name: 'GoneError',
        message: 'Demo payments and checkout have been retired.',
      },
    };
  },
};
