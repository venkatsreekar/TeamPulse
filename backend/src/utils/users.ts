import { errors } from '@strapi/utils';
import { getAsiaKolkataDateString } from './date';
import { APP_ROLES } from './roles';
import { sanitizeUser } from './sanitize';

const { ValidationError, NotFoundError, ForbiddenError } = errors;

const USER_UID = 'plugin::users-permissions.user';

export const USER_SAFE_POPULATE = {
  role: {
    fields: ['id', 'name', 'type'] as ('id' | 'name' | 'type')[],
  },
  teamProfile: {
    fields: ['documentId', 'displayName', 'designation', 'department'] as (
      | 'documentId'
      | 'displayName'
      | 'designation'
      | 'department'
    )[],
  },
};

export async function findUserByIdOrDocumentId(
  strapi: any,
  identifier: string | number
): Promise<any | null> {
  if (identifier === undefined || identifier === null || identifier === '') {
    return null;
  }

  const asNumber = typeof identifier === 'number' ? identifier : Number(identifier);
  const where =
    Number.isInteger(asNumber) && asNumber > 0 && String(asNumber) === String(identifier).trim()
      ? { id: asNumber }
      : { documentId: String(identifier).trim() };

  return strapi.db.query(USER_UID).findOne({
    where,
    populate: ['role', 'teamProfile'],
  });
}

/**
 * Validates that an assignee/assignedTo reference points to an existing, active (blocked = false) user.
 */
export async function resolveActiveAssigneeId(
  strapi: any,
  identifier: unknown,
  fieldName = 'assignee',
  allowedRoleNames?: readonly string[]
): Promise<number> {
  if (identifier === undefined || identifier === null || identifier === '') {
    throw new ValidationError(`${fieldName} is required`);
  }

  let targetId: string | number | undefined;
  if (typeof identifier === 'number' || typeof identifier === 'string') {
    targetId = identifier;
  } else if (typeof identifier === 'object' && identifier !== null) {
    const obj = identifier as Record<string, unknown>;
    if (typeof obj.id === 'number' || typeof obj.id === 'string') {
      targetId = obj.id;
    } else if (typeof obj.documentId === 'string') {
      targetId = obj.documentId;
    }
  }

  if (targetId === undefined) {
    throw new ValidationError(`${fieldName} must be a valid user identifier`);
  }

  const user = await findUserByIdOrDocumentId(strapi, targetId);
  if (!user) {
    throw new NotFoundError(`Target ${fieldName} user not found`);
  }
  if (user.blocked) {
    throw new ValidationError(`Cannot assign to inactive user (${user.email})`);
  }
  if (allowedRoleNames && !allowedRoleNames.includes(user.role?.name)) {
    throw new ForbiddenError(
      `You can only assign tasks to: ${allowedRoleNames.join(', ')}`
    );
  }

  return Number(user.id);
}

/**
 * Computes today's Asia/Kolkata standup submission status across all active Developers.
 */
export async function getStandupComplianceToday(strapi: any) {
  const todayDate = getAsiaKolkataDateString();
  const [activeDevelopers, todaysUpdates] = await Promise.all([
    strapi.db.query(USER_UID).findMany({
      where: {
        blocked: false,
        role: { name: { $in: [APP_ROLES.DEVELOPER, APP_ROLES.TESTER] } },
      },
      populate: ['role', 'teamProfile'],
      orderBy: [{ id: 'asc' }],
    }),
    strapi.documents('api::daily-update.daily-update').findMany({
      filters: { date: todayDate },
      populate: { user: { fields: ['id'] } },
      limit: 500,
    }),
  ]);

  const submittedIds = new Set<number>();
  for (const upd of todaysUpdates as Array<{ user?: { id?: number } }>) {
    if (upd.user?.id !== undefined) {
      submittedIds.add(Number(upd.user.id));
    }
  }

  const missingDevelopers = (activeDevelopers as any[])
    .filter((dev) => !submittedIds.has(Number(dev.id)))
    .map(sanitizeUser)
    .filter(Boolean);

  return {
    date: todayDate,
    expectedDevelopers: activeDevelopers.length,
    submittedTodayCount: activeDevelopers.length - missingDevelopers.length,
    missingDevelopers,
  };
}
