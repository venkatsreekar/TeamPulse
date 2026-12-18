import { errors } from '@strapi/utils';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import { sanitizeCompanyMembership } from '../../../utils/tenancy';
import { assertOnlyAllowedKeys, requireNonEmptyString, unwrapBodyData } from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const TRANSFER_UID = 'api::ownership-transfer-request.ownership-transfer-request';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';
const ROLE_UID = 'plugin::users-permissions.role';
const TRANSFER_TTL_DAYS = 7;

function sanitizeTransfer(row: any) {
  if (!row || typeof row !== 'object') return null;
  return {
    documentId: row.documentId ?? null,
    status: row.status,
    expiresAt: row.expiresAt ?? null,
    respondedAt: row.respondedAt ?? null,
    fromMembership: row.fromMembership ? sanitizeCompanyMembership(row.fromMembership) : null,
    toMembership: row.toMembership ? sanitizeCompanyMembership(row.toMembership) : null,
    createdAt: row.createdAt ?? null,
  };
}

export default {
  async find(ctx: any) {
    const company = ctx.state.company;
    const rows = await strapi.db.query(TRANSFER_UID).findMany({
      where: { company: { id: company.id } },
      populate: {
        fromMembership: { populate: ['user', 'company'] },
        toMembership: { populate: ['user', 'company'] },
      },
      orderBy: { createdAt: 'desc' },
      limit: 50,
    });

    ctx.body = {
      data: rows.map(sanitizeTransfer),
    };
  },

  async create(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['toMembershipDocumentId'],
      'Invalid fields for ownership transfer initiation'
    );

    const toDocId = requireNonEmptyString(body.toMembershipDocumentId, 'toMembershipDocumentId');

    const targetMembership = await strapi.db.query(MEMBERSHIP_UID).findOne({
      where: {
        documentId: toDocId,
        company: { id: company.id },
      },
      populate: ['user', 'company'],
    });

    if (!targetMembership) {
      throw new NotFoundError('Target Manager not found in your company');
    }

    if (targetMembership.membershipType !== 'MANAGER') {
      throw new ValidationError('Ownership can only be transferred to an existing active Manager');
    }

    if (targetMembership.status !== 'ACTIVE' || targetMembership.user?.blocked) {
      throw new ValidationError('Target Manager account must be active');
    }

    if (Number(targetMembership.id) === Number(actorMembership.id)) {
      throw new ValidationError('Cannot transfer ownership to yourself');
    }

    const existingPending = await strapi.db.query(TRANSFER_UID).findOne({
      where: {
        company: { id: company.id },
        status: 'PENDING',
      },
    });
    if (existingPending) {
      throwConflict(ctx, 'A pending ownership transfer already exists for this company');
    }

    const expiresAt = new Date(Date.now() + TRANSFER_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

    try {
      const created = await strapi.documents(TRANSFER_UID).create({
        data: {
          company: company.id,
          fromMembership: actorMembership.id,
          toMembership: targetMembership.id,
          status: 'PENDING',
          expiresAt,
          pendingCompanyKey: String(company.id),
        },
        populate: {
          fromMembership: { populate: { user: true, company: true } },
          toMembership: { populate: { user: true, company: true } },
        },
      });

      ctx.status = 201;
      ctx.body = {
        data: sanitizeTransfer(created),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'A pending ownership transfer already exists for this company');
      }
      throw err;
    }
  },

  async cancel(ctx: any) {
    const company = ctx.state.company;
    const documentId = String(ctx.params.documentId || '').trim();

    const transfer = await strapi.db.query(TRANSFER_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: {
        fromMembership: { populate: ['user', 'company'] },
        toMembership: { populate: ['user', 'company'] },
      },
    });

    if (!transfer) {
      throw new NotFoundError('Ownership transfer request not found');
    }

    if (transfer.status !== 'PENDING') {
      throw new ValidationError(`Cannot cancel a transfer with status ${transfer.status}`);
    }

    const updated = await strapi.documents(TRANSFER_UID).update({
      documentId: transfer.documentId,
      data: {
        status: 'CANCELLED',
        respondedAt: new Date().toISOString(),
        pendingCompanyKey: null,
      },
      populate: {
        fromMembership: { populate: { user: true, company: true } },
        toMembership: { populate: { user: true, company: true } },
      },
    });

    ctx.body = {
      data: sanitizeTransfer(updated),
    };
  },

  async accept(ctx: any) {
    const company = ctx.state.company;
    const actorMembership = ctx.state.membership;
    const documentId = String(ctx.params.documentId || '').trim();

    const transfer = await strapi.db.query(TRANSFER_UID).findOne({
      where: {
        documentId,
        company: { id: company.id },
      },
      populate: {
        fromMembership: { populate: ['user'] },
        toMembership: { populate: ['user'] },
      },
    });

    if (!transfer) {
      throw new NotFoundError('Ownership transfer request not found');
    }

    if (Number(transfer.toMembership?.id) !== Number(actorMembership.id)) {
      throw new ForbiddenError('Only the designated target Manager can accept this ownership transfer');
    }

    if (transfer.status !== 'PENDING') {
      throw new ValidationError(`This transfer request is already ${String(transfer.status).toLowerCase()}`);
    }

    if (new Date(transfer.expiresAt).getTime() <= Date.now()) {
      await strapi.documents(TRANSFER_UID).update({
        documentId: transfer.documentId,
        data: {
          status: 'EXPIRED',
          pendingCompanyKey: null,
          respondedAt: new Date().toISOString(),
        },
      });
      throw new ValidationError('This ownership transfer request has expired');
    }

    const [ownerRole, managerRole] = await Promise.all([
      strapi.db.query(ROLE_UID).findOne({ where: { name: 'Primary Owner' } }),
      strapi.db.query(ROLE_UID).findOne({ where: { name: 'Manager' } }),
    ]);

    if (!ownerRole || !managerRole) {
      throw new Error('Primary Owner or Manager application roles are not configured');
    }

    const nowIso = new Date().toISOString();

    await strapi.db.transaction(async ({ trx }: any) => {
      // Lock transfer row inside transaction to prevent concurrent double-acceptance
      const lockedTransferRows = await trx('ownership_transfer_requests')
        .where({ id: transfer.id })
        .forUpdate();
      const lockedTransfer = lockedTransferRows?.[0];
      if (!lockedTransfer || lockedTransfer.status !== 'PENDING') {
        throw new ValidationError('Transfer request is no longer pending');
      }

      const lockedFromRows = await trx('company_memberships')
        .where({ id: transfer.fromMembership.id })
        .forUpdate();
      const lockedToRows = await trx('company_memberships')
        .where({ id: transfer.toMembership.id })
        .forUpdate();

      const fromRow = lockedFromRows?.[0];
      const toRow = lockedToRows?.[0];

      if (!fromRow || fromRow.membership_type !== 'PRIMARY_OWNER') {
        throw new ValidationError('Source member is no longer the Primary Owner');
      }
      if (!toRow || toRow.membership_type !== 'MANAGER' || toRow.status !== 'ACTIVE') {
        throw new ValidationError('Target member is no longer an active Manager');
      }

      // 1. Demote old Primary Owner first (clears unique primary_owner_company_key)
      await trx('company_memberships')
        .where({ id: fromRow.id })
        .update({
          membership_type: 'MANAGER',
          primary_owner_company_key: null,
          updated_at: new Date(),
        });

      // 2. Promote target Manager to Primary Owner
      await trx('company_memberships')
        .where({ id: toRow.id })
        .update({
          membership_type: 'PRIMARY_OWNER',
          primary_owner_company_key: String(company.id),
          updated_at: new Date(),
        });

      // 3. Keep Strapi user roles in sync
      if (transfer.fromMembership.user?.id) {
        await trx('up_users_role_lnk')
          .where({ user_id: transfer.fromMembership.user.id })
          .update({ role_id: managerRole.id });
      }
      if (transfer.toMembership.user?.id) {
        await trx('up_users_role_lnk')
          .where({ user_id: transfer.toMembership.user.id })
          .update({ role_id: ownerRole.id });
      }

      // 4. Mark transfer ACCEPTED and release pendingCompanyKey
      await trx('ownership_transfer_requests')
        .where({ id: lockedTransfer.id })
        .update({
          status: 'ACCEPTED',
          pending_company_key: null,
          responded_at: nowIso,
          updated_at: new Date(),
        });
    });

    const updated = await strapi.db.query(TRANSFER_UID).findOne({
      where: { id: transfer.id },
      populate: {
        fromMembership: { populate: ['user', 'company'] },
        toMembership: { populate: ['user', 'company'] },
      },
    });

    ctx.body = {
      data: sanitizeTransfer(updated),
    };
  },
};
