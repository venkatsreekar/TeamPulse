import { errors } from '@strapi/utils';
import { normalizeDailyUpdateDate } from '../../../utils/date';
import { isUniqueConstraintError, throwConflict } from '../../../utils/errors';
import { isDeveloper, requireActiveUser } from '../../../utils/roles';
import { canViewBlocker, sanitizeDailyUpdate } from '../../../utils/sanitize';
import {
  findUserByIdOrDocumentId,
  getStandupComplianceToday,
  USER_SAFE_POPULATE,
} from '../../../utils/users';
import {
  assertOnlyAllowedKeys,
  optionalNullableString,
  parsePagination,
  requireNonEmptyString,
  unwrapBodyData,
} from '../../../utils/validation';

const { ForbiddenError, NotFoundError, ValidationError } = errors;

const DAILY_UPDATE_UID = 'api::daily-update.daily-update';
const BLOCKER_UID = 'api::blocker.blocker';

const DAILY_UPDATE_POPULATE = {
  user: { populate: USER_SAFE_POPULATE },
  linkedBlocker: {
    fields: ['documentId', 'title', 'severity', 'status'] as (
      | 'documentId'
      | 'title'
      | 'severity'
      | 'status'
    )[],
  },
};

/**
 * Validates an optional linkedBlocker reference against blockers visible to the current user.
 */
async function resolveLinkedBlockerId(currentUser: any, rawValue: unknown): Promise<number | null> {
  if (rawValue === null || rawValue === '') {
    return null;
  }

  const ref = String(rawValue).trim();
  if (!ref) {
    return null;
  }

  const blocker = (await strapi.documents(BLOCKER_UID).findOne({
    documentId: ref,
    populate: {
      reportedBy: { fields: ['id'] },
      assignedTo: { fields: ['id'] },
    },
  })) as any;

  if (!blocker) {
    throw new NotFoundError('Linked blocker not found');
  }

  if (!canViewBlocker(currentUser, blocker)) {
    throw new ForbiddenError('You do not have permission to link this blocker');
  }

  return Number(blocker.id);
}

export default {
  async find(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const { page, pageSize } = parsePagination(ctx.query);

    const dateFilter = ctx.query?.date;
    const userFilter = ctx.query?.user;

    const filters: Record<string, any> = {};

    if (dateFilter !== undefined && dateFilter !== '') {
      filters.date = normalizeDailyUpdateDate(String(dateFilter));
    }

    if (isDeveloper(currentUser)) {
      filters.user = { id: currentUser.id };
    } else if (userFilter !== undefined && userFilter !== '') {
      const targetUser = await findUserByIdOrDocumentId(strapi, String(userFilter));
      if (!targetUser) {
        const standupCompliance = await getStandupComplianceToday(strapi);
        ctx.body = {
          data: [],
          meta: {
            pagination: { page, pageSize, pageCount: 1, total: 0 },
            standupCompliance,
          },
        };
        return;
      }
      filters.user = { id: targetUser.id };
    }

    const [updates, total, standupCompliance] = await Promise.all([
      strapi.documents(DAILY_UPDATE_UID).findMany({
        filters,
        populate: DAILY_UPDATE_POPULATE,
        sort: [{ date: 'desc' }, { createdAt: 'desc' }],
        limit: pageSize,
        start: (page - 1) * pageSize,
      }),
      strapi.documents(DAILY_UPDATE_UID).count({ filters }),
      !isDeveloper(currentUser) ? getStandupComplianceToday(strapi) : Promise.resolve(undefined),
    ]);

    const meta: Record<string, any> = {
      pagination: {
        page,
        pageSize,
        pageCount: Math.max(1, Math.ceil(total / pageSize)),
        total,
      },
    };
    if (standupCompliance) {
      meta.standupCompliance = standupCompliance;
    }

    ctx.body = {
      data: updates.map(sanitizeDailyUpdate),
      meta,
    };
  },

  async findOne(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    const documentId = ctx.params.documentId || ctx.params.id;

    const update = (await strapi.documents(DAILY_UPDATE_UID).findOne({
      documentId,
      populate: DAILY_UPDATE_POPULATE,
    })) as any;

    if (!update) {
      throw new NotFoundError('Daily update not found');
    }

    if (isDeveloper(currentUser) && Number(update.user?.id) !== Number(currentUser.id)) {
      throw new ForbiddenError('You can only view your own daily updates');
    }

    ctx.body = {
      data: sanitizeDailyUpdate(update),
    };
  },

  async create(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    if (!isDeveloper(currentUser)) {
      throw new ForbiddenError('Only Developers can submit daily updates');
    }

    const body = unwrapBodyData(ctx);
    assertOnlyAllowedKeys(
      body,
      ['date', 'yesterday', 'today', 'hasBlockers', 'blockerDetails', 'linkedBlocker'],
      'Invalid or unauthorized daily update fields'
    );

    const normalizedDate = normalizeDailyUpdateDate(body.date);
    const yesterday = requireNonEmptyString(body.yesterday, 'yesterday', { minLength: 1 });
    const today = requireNonEmptyString(body.today, 'today', { minLength: 1 });

    if (body.hasBlockers !== undefined && typeof body.hasBlockers !== 'boolean') {
      throw new ValidationError('hasBlockers must be a boolean');
    }
    const hasBlockers = Boolean(body.hasBlockers ?? false);
    const blockerDetails = optionalNullableString(body.blockerDetails, 'blockerDetails') ?? null;

    if (hasBlockers && !blockerDetails) {
      throw new ValidationError('blockerDetails is required when hasBlockers is true');
    }

    const linkedBlockerId =
      body.linkedBlocker !== undefined
        ? await resolveLinkedBlockerId(currentUser, body.linkedBlocker)
        : null;

    const uniqueKey = `${currentUser.id}:${normalizedDate}`;

    try {
      const created = await strapi.documents(DAILY_UPDATE_UID).create({
        data: {
          date: normalizedDate,
          yesterday,
          today,
          hasBlockers,
          blockerDetails,
          linkedBlocker: linkedBlockerId,
          user: currentUser.id,
          uniqueKey,
        },
        populate: DAILY_UPDATE_POPULATE,
      });

      ctx.status = 201;
      ctx.body = {
        data: sanitizeDailyUpdate(created),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, `Daily update already submitted for ${normalizedDate}`);
      }
      throw err;
    }
  },

  async update(ctx: any) {
    const currentUser = requireActiveUser(ctx);
    if (!isDeveloper(currentUser)) {
      throw new ForbiddenError('Only Developers can edit daily updates');
    }

    const documentId = ctx.params.documentId || ctx.params.id;
    const existing = (await strapi.documents(DAILY_UPDATE_UID).findOne({
      documentId,
      populate: DAILY_UPDATE_POPULATE,
    })) as any;

    if (!existing) {
      throw new NotFoundError('Daily update not found');
    }

    if (Number(existing.user?.id) !== Number(currentUser.id)) {
      throw new ForbiddenError('You can only edit your own daily updates');
    }

    const body = unwrapBodyData(ctx);
    if (Object.keys(body).length === 0) {
      throw new ValidationError('No update fields provided');
    }

    assertOnlyAllowedKeys(
      body,
      ['date', 'yesterday', 'today', 'hasBlockers', 'blockerDetails', 'linkedBlocker'],
      'Invalid or immutable daily update fields'
    );

    const updateData: Record<string, any> = {};

    if (body.date !== undefined) {
      const normalizedDate = normalizeDailyUpdateDate(body.date);
      updateData.date = normalizedDate;
      updateData.uniqueKey = `${currentUser.id}:${normalizedDate}`;
    }

    if (body.yesterday !== undefined) {
      updateData.yesterday = requireNonEmptyString(body.yesterday, 'yesterday', { minLength: 1 });
    }

    if (body.today !== undefined) {
      updateData.today = requireNonEmptyString(body.today, 'today', { minLength: 1 });
    }

    if (body.hasBlockers !== undefined) {
      if (typeof body.hasBlockers !== 'boolean') {
        throw new ValidationError('hasBlockers must be a boolean');
      }
      updateData.hasBlockers = body.hasBlockers;
    }

    if (body.blockerDetails !== undefined) {
      updateData.blockerDetails = optionalNullableString(body.blockerDetails, 'blockerDetails') ?? null;
    }

    if (body.linkedBlocker !== undefined) {
      updateData.linkedBlocker = await resolveLinkedBlockerId(currentUser, body.linkedBlocker);
    }

    const finalHasBlockers =
      updateData.hasBlockers !== undefined ? updateData.hasBlockers : Boolean(existing.hasBlockers);
    const finalBlockerDetails =
      updateData.blockerDetails !== undefined
        ? updateData.blockerDetails
        : existing.blockerDetails ?? null;

    if (finalHasBlockers && !finalBlockerDetails) {
      throw new ValidationError('blockerDetails is required when hasBlockers is true');
    }

    try {
      const updated = await strapi.documents(DAILY_UPDATE_UID).update({
        documentId,
        data: updateData,
        populate: DAILY_UPDATE_POPULATE,
      });

      ctx.body = {
        data: sanitizeDailyUpdate(updated),
      };
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throwConflict(ctx, 'Daily update already exists for the target date');
      }
      throw err;
    }
  },
};
