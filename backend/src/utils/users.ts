import { errors } from '@strapi/utils';

const { ValidationError, NotFoundError } = errors;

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
  fieldName = 'assignee'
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

  return Number(user.id);
}
