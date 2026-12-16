import { errors } from '@strapi/utils';
import { getAsiaKolkataDateString } from './date';
import { isUniqueConstraintError, throwConflict } from './errors';
import { ALL_APP_ROLE_NAMES, APP_ROLES, type AppRoleName } from './roles';
import { sanitizeUser } from './sanitize';
import { optionalNullableString, requireNonEmptyString, validateEnum } from './validation';

const { ValidationError, NotFoundError, ForbiddenError } = errors;

const USER_UID = 'plugin::users-permissions.user';
const ROLE_UID = 'plugin::users-permissions.role';
const TEAM_PROFILE_UID = 'api::team-profile.team-profile';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export interface ProvisionTeamMemberInput {
  displayName: unknown;
  email: unknown;
  password: unknown;
  passwordFieldName?: string;
  designation?: unknown;
  department?: unknown;
  defaultDesignation?: string;
  defaultDepartment?: string;
  roleName: unknown;
}

/**
 * Validates fields, ensures email uniqueness, and atomically creates a user + TeamProfile.
 */
export async function provisionTeamMemberAccount(
  strapi: any,
  ctx: any,
  input: ProvisionTeamMemberInput
) {
  const displayName = requireNonEmptyString(input.displayName, 'displayName', {
    minLength: 2,
    maxLength: 100,
  });
  const rawEmail = requireNonEmptyString(input.email, 'email', { minLength: 6, maxLength: 254 });
  const email = rawEmail.toLowerCase();

  if (!EMAIL_REGEX.test(email)) {
    throw new ValidationError('email must be a valid email address');
  }

  const password = requireNonEmptyString(
    input.password,
    input.passwordFieldName ?? 'password',
    { minLength: 6, maxLength: 128 }
  );

  let designation: string;
  if (input.defaultDesignation !== undefined) {
    const parsed = optionalNullableString(input.designation, 'designation', { maxLength: 100 });
    designation = parsed ?? input.defaultDesignation;
    if (designation.length < 2) {
      throw new ValidationError('designation must be at least 2 characters');
    }
  } else {
    designation = requireNonEmptyString(input.designation, 'designation', {
      minLength: 2,
      maxLength: 100,
    });
  }

  let department: string;
  if (input.defaultDepartment !== undefined) {
    const parsed = optionalNullableString(input.department, 'department', { maxLength: 100 });
    department = parsed ?? input.defaultDepartment;
    if (department.length < 2) {
      throw new ValidationError('department must be at least 2 characters');
    }
  } else {
    department = requireNonEmptyString(input.department, 'department', {
      minLength: 2,
      maxLength: 100,
    });
  }

  const roleName = validateEnum(input.roleName, ALL_APP_ROLE_NAMES as readonly AppRoleName[], 'role');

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
        strapi.log.error('Failed compensating cleanup for orphaned user', cleanupErr);
      }
    }

    if (isUniqueConstraintError(err)) {
      throwConflict(ctx, 'An account with this email already exists');
    }
    throw err;
  }

  return findUserByIdOrDocumentId(strapi, createdUser.id);
}
