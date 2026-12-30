import { errors } from '@strapi/utils';
import { throwConflict } from '../../../utils/errors';
import {
  generateInviteToken,
  hashInviteToken,
  INVITABLE_ROLES,
  isPrimaryOwnerMembership,
  sanitizeCompanyInvitation,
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

const USER_UID = 'plugin::users-permissions.user';
const INVITATION_UID = 'api::company-invitation.company-invitation';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_INVITE_TTL_DAYS = 7;

export default {
  async validateToken(ctx: any) {
    const rawToken = typeof ctx.query?.token === 'string' ? ctx.query.token.trim() : '';
    if (!rawToken) {
      throw new ValidationError('Invitation token is required');
    }

    const tokenHash = hashInviteToken(rawToken);
    const invitation = await strapi.db.query(INVITATION_UID).findOne({
      where: { tokenHash },
      populate: ['company'],
    });

    if (!invitation) {
      throw new NotFoundError('Invitation not found or invalid');
    }

    if (invitation.status !== 'PENDING') {
      throw new ValidationError(`This invitation is ${String(invitation.status).toLowerCase()}`);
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

    ctx.body = {
      data: {
        valid: true,
        email: invitation.email,
        invitedRole: invitation.invitedRole,
        displayName: invitation.displayName ?? null,
        designation: invitation.designation ?? null,
        department: invitation.department ?? null,
        expiresAt: invitation.expiresAt,
        company: {
          name: invitation.company.name,
          slug: invitation.company.slug,
        },
      },
    };
  },

  async find(ctx: any) {
    const company = ctx.state.company;
    const { page, pageSize } = parsePagination(ctx.query);

    const rows = await strapi.db.query(INVITATION_UID).findMany({
      where: { company: { id: company.id } },
      populate: ['company', 'invitedBy'],
      orderBy: { createdAt: 'desc' },
    });

    const total = rows.length;
    const start = (page - 1) * pageSize;

    ctx.body = {
      data: rows.slice(start, start + pageSize).map(sanitizeCompanyInvitation),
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

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const actorUser = ctx.state.tenantUser;

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['email', 'invitedRole', 'displayName', 'designation', 'department'],
      'Invalid fields for company invitation'
    );

    const email = requireNonEmptyString(body.email, 'email', { maxLength: 150 }).toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      throw new ValidationError('Please provide a valid email address');
    }

    const rawRole = body.invitedRole !== undefined ? String(body.invitedRole).trim().toUpperCase() : 'RESOURCE';
    if (rawRole === 'MANAGER' || rawRole === 'PRIMARY_OWNER') {
      ctx.status = 403;
      ctx.body = {
        data: null,
        error: {
          status: 403,
          name: 'ForbiddenError',
          message: 'Only one Manager is allowed per workspace. Manager invitations are disabled.',
        },
      };
      return;
    }
    const invitedRole = validateEnum(rawRole, INVITABLE_ROLES, 'invitedRole');

    const existingUser = await strapi.db.query(USER_UID).findOne({
      where: { email },
    });
    if (existingUser) {
      throwConflict(ctx, `An account with email ${email} already exists`);
    }

    const existingPending = await strapi.db.query(INVITATION_UID).findOne({
      where: {
        company: { id: company.id },
        email,
        status: 'PENDING',
      },
    });

    if (existingPending) {
      throwConflict(ctx, `A pending invitation already exists for ${email}`);
    }

    const displayName = optionalNullableString(body.displayName, 'displayName', { maxLength: 100 });
    const designation = optionalNullableString(body.designation, 'designation', { maxLength: 100 });
    const department = optionalNullableString(body.department, 'department', { maxLength: 100 });

    const { rawToken, tokenHash } = generateInviteToken();
    const expiresAt = new Date(Date.now() + DEFAULT_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

    const created = await strapi.documents(INVITATION_UID).create({
      data: {
        email,
        tokenHash,
        invitedRole,
        status: 'PENDING',
        displayName: displayName ?? null,
        designation: designation ?? null,
        department: department ?? null,
        expiresAt,
        company: company.id,
        invitedBy: actorUser.id,
      },
      populate: {
        company: true,
        invitedBy: true,
      },
    });

    ctx.status = 201;
    ctx.body = {
      data: sanitizeCompanyInvitation(created),
      inviteToken: rawToken,
    };
  },

  async revoke(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const invitation = await strapi.db.query(INVITATION_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: ['company', 'invitedBy'],
    });

    if (!invitation) {
      throw new NotFoundError('Invitation not found');
    }

    if (
      invitation.invitedRole === 'MANAGER' &&
      !isPrimaryOwnerMembership(actorMembership.membershipType)
    ) {
      throw new ForbiddenError('Only the Primary Owner can revoke a Manager invitation');
    }

    if (invitation.status !== 'PENDING') {
      throw new ValidationError(`Cannot revoke an invitation with status ${invitation.status}`);
    }

    const updated = await strapi.documents(INVITATION_UID).update({
      documentId: invitation.documentId,
      data: { status: 'REVOKED' },
      populate: {
        company: true,
        invitedBy: true,
      },
    });

    ctx.body = {
      data: sanitizeCompanyInvitation(updated),
    };
  },
};
