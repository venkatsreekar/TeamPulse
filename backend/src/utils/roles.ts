import { errors } from '@strapi/utils';

const { UnauthorizedError, ForbiddenError } = errors;

export const APP_ROLES = {
  ADMIN: 'Admin',
  TEAM_LEAD: 'Team Lead',
  DEVELOPER: 'Developer',
  TESTER: 'Tester',
} as const;

export type AppRoleName = (typeof APP_ROLES)[keyof typeof APP_ROLES];

export const ALL_APP_ROLE_NAMES: readonly AppRoleName[] = [
  APP_ROLES.ADMIN,
  APP_ROLES.TEAM_LEAD,
  APP_ROLES.DEVELOPER,
  APP_ROLES.TESTER,
];

export interface AuthUserLike {
  id: number;
  documentId?: string;
  email?: string;
  blocked?: boolean;
  role?: {
    id: number;
    name: string;
    type?: string;
  } | null;
}

export function getUserRoleName(user?: AuthUserLike | null): string {
  return user?.role?.name?.trim() ?? '';
}

export function isAdmin(user?: AuthUserLike | null): boolean {
  return getUserRoleName(user) === APP_ROLES.ADMIN;
}

export function isTeamLead(user?: AuthUserLike | null): boolean {
  return getUserRoleName(user) === APP_ROLES.TEAM_LEAD;
}

export function isDeveloper(user?: AuthUserLike | null): boolean {
  return getUserRoleName(user) === APP_ROLES.DEVELOPER;
}

export function isTester(user?: AuthUserLike | null): boolean {
  return getUserRoleName(user) === APP_ROLES.TESTER;
}

export function isDeveloperOrTester(user?: AuthUserLike | null): boolean {
  return isDeveloper(user) || isTester(user);
}

export function isAdminOrLead(user?: AuthUserLike | null): boolean {
  return isAdmin(user) || isTeamLead(user);
}

export function requireActiveUser(ctx: any): AuthUserLike {
  const user = ctx?.state?.user as AuthUserLike | undefined;
  if (!user || !user.id) {
    throw new UnauthorizedError('Authentication required');
  }
  if (user.blocked) {
    throw new ForbiddenError('Your account has been deactivated');
  }
  if (!ALL_APP_ROLE_NAMES.includes(getUserRoleName(user) as AppRoleName)) {
    throw new ForbiddenError('Valid application role required');
  }
  return user;
}
