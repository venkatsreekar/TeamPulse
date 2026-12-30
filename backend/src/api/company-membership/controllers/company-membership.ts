import { errors } from '@strapi/utils';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import {
  invalidateUserRefreshTokens,
  isPrimaryOwnerMembership,
  MEMBERSHIP_STATUSES,
  MEMBERSHIP_TYPES,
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

const USER_UID = 'plugin::users-permissions.user';
const ROLE_UID = 'plugin::users-permissions.role';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const { page, pageSize } = parsePagination(ctx.query);

    const statusFilter = typeof ctx.query?.status === 'string' ? ctx.query.status.trim() : '';
    const typeFilter =
      typeof ctx.query?.membershipType === 'string' ? ctx.query.membershipType.trim() : '';
    const search = typeof ctx.query?.q === 'string' ? ctx.query.q.trim().toLowerCase() : '';

    const where: Record<string, any> = {
      company: { id: company.id },
    };

    if (statusFilter) {
      where.status = validateEnum(statusFilter, MEMBERSHIP_STATUSES, 'status');
    }

    if (typeFilter) {
      where.membershipType = validateEnum(typeFilter, MEMBERSHIP_TYPES, 'membershipType');
    }

    const rows = await strapi.db.query(MEMBERSHIP_UID).findMany({
      where,
      populate: ['company', 'user'],
      orderBy: { id: 'asc' },
    });

    const filtered = rows
      .map(sanitizeCompanyMembership)
      .filter((m: any): m is NonNullable<typeof m> => Boolean(m))
      .filter((m: any) => {
        if (!search) return true;
        return [
          m.displayName,
          m.user?.email ?? '',
          m.designation ?? '',
          m.department ?? '',
          m.membershipType,
        ].some((v) => v.toLowerCase().includes(search));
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
    const documentId = String(ctx.params.documentId || '').trim();

    const membership = await strapi.db.query(MEMBERSHIP_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: ['company', 'user'],
    });

    if (!membership) {
      throw new NotFoundError('Company member not found');
    }

    ctx.body = {
      data: sanitizeCompanyMembership(membership),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;

    if (!isPrimaryOwnerMembership(actorMembership.membershipType)) {
      throw new ForbiddenError('Only the Primary Owner can directly create Managers');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['displayName', 'email', 'password', 'designation', 'department', 'membershipType'],
      'Invalid fields for creating a company member'
    );

    const membershipType = body.membershipType ?? 'RESOURCE';
    if (membershipType === 'PRIMARY_OWNER' || membershipType === 'MANAGER') {
      ctx.status = 403;
      ctx.body = {
        data: null,
        error: {
          status: 403,
          name: 'ForbiddenError',
          message: 'Each workspace supports exactly one Manager. Additional Manager creation is disabled.',
        },
      };
      return;
    }
    if (membershipType !== 'RESOURCE') {
      throw new ValidationError('membershipType must be RESOURCE');
    }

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

    const designation =
      optionalNullableString(body.designation, 'designation', { maxLength: 100 }) ??
      (membershipType === 'MANAGER' ? 'Project Manager' : 'Team Resource');
    const department =
      optionalNullableString(body.department, 'department', { maxLength: 100 }) ?? 'Operations';

    const existingUser = await strapi.db.query(USER_UID).findOne({
      where: { email },
    });
    if (existingUser) {
      throwConflict(ctx, `An account with email ${email} already exists`);
    }

    const roleName = membershipType === 'MANAGER' ? 'Manager' : 'Resource';
    const roleRecord = await strapi.db.query(ROLE_UID).findOne({
      where: { name: roleName },
    });
    if (!roleRecord) {
      throw new Error(`Application role "${roleName}" is not configured`);
    }

    let createdUser: any = null;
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

      const createdMembership = await strapi.documents(MEMBERSHIP_UID).create({
        data: {
          user: createdUser.id,
          company: company.id,
          membershipType,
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

      ctx.status = 201;
      ctx.body = {
        data: sanitizeCompanyMembership(createdMembership),
      };
    } catch (err) {
      if (createdUser?.id) {
        await strapi.plugin('users-permissions').service('user').remove({ id: createdUser.id });
      }
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'A user with this email or membership already exists');
      }
      throw err;
    }
  },

  async updateStatus(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const target = await strapi.db.query(MEMBERSHIP_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: ['company', 'user'],
    });

    if (!target) {
      throw new NotFoundError('Company member not found');
    }

    if (target.membershipType === 'PRIMARY_OWNER') {
      throw new ForbiddenError('The Primary Owner membership cannot be deactivated');
    }

    if (
      target.membershipType === 'MANAGER' &&
      !isPrimaryOwnerMembership(actorMembership.membershipType)
    ) {
      throw new ForbiddenError('Only the Primary Owner can change a Manager status');
    }

    if (Number(target.id) === Number(actorMembership.id)) {
      throw new ValidationError('You cannot change your own active status');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(body, ['status'], 'Only status can be updated');
    const nextStatus = validateEnum(body.status, MEMBERSHIP_STATUSES, 'status');

    await strapi.documents(MEMBERSHIP_UID).update({
      documentId: target.documentId,
      data: { status: nextStatus },
    });

    if (target.user?.id) {
      const shouldBlock = nextStatus === 'INACTIVE';
      await strapi.plugin('users-permissions').service('user').edit(target.user.id, {
        blocked: shouldBlock,
      });
      if (shouldBlock) {
        await invalidateUserRefreshTokens(strapi, target.user.id);
      }
    }

    const updated = await strapi.db.query(MEMBERSHIP_UID).findOne({
      where: { id: target.id },
      populate: ['company', 'user'],
    });

    ctx.body = {
      data: sanitizeCompanyMembership(updated),
    };
  },

  async remove(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const target = await strapi.db.query(MEMBERSHIP_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: ['company', 'user'],
    });

    if (!target) {
      throw new NotFoundError('Company member not found');
    }

    if (target.membershipType === 'PRIMARY_OWNER') {
      throw new ForbiddenError('The Primary Owner cannot be removed');
    }

    if (
      target.membershipType === 'MANAGER' &&
      !isPrimaryOwnerMembership(actorMembership.membershipType)
    ) {
      throw new ForbiddenError('Only the Primary Owner can remove a Manager');
    }

    if (Number(target.id) === Number(actorMembership.id)) {
      throw new ValidationError('You cannot remove your own membership');
    }

    await strapi.documents(MEMBERSHIP_UID).update({
      documentId: target.documentId,
      data: { status: 'INACTIVE' },
    });

    if (target.user?.id) {
      await strapi.plugin('users-permissions').service('user').edit(target.user.id, {
        blocked: true,
      });
      await invalidateUserRefreshTokens(strapi, target.user.id);
    }

    ctx.body = {
      data: {
        documentId: target.documentId,
        removed: true,
      },
    };
  },
};
