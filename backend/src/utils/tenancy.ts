import crypto from 'crypto';
import { errors } from '@strapi/utils';

const { UnauthorizedError, ForbiddenError, ValidationError } = errors;

export const MEMBERSHIP_TYPES = ['PRIMARY_OWNER', 'MANAGER', 'RESOURCE'] as const;
export type MembershipType = (typeof MEMBERSHIP_TYPES)[number];

export const INVITABLE_ROLES = ['MANAGER', 'RESOURCE'] as const;
export type InvitableRole = (typeof INVITABLE_ROLES)[number];

export const PORTAL_TYPES = ['manager', 'resource'] as const;
export type PortalType = (typeof PORTAL_TYPES)[number];

export const MEMBERSHIP_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const COMPANY_STATUSES = ['PENDING_ACTIVATION', 'ACTIVE', 'INACTIVE'] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

const USER_UID = 'plugin::users-permissions.user';
const MEMBERSHIP_UID = 'api::company-membership.company-membership';

export function isPrimaryOwnerMembership(membershipType?: string | null): boolean {
  return membershipType === 'PRIMARY_OWNER';
}

export function isManagerPortalMembership(membershipType?: string | null): boolean {
  return membershipType === 'PRIMARY_OWNER' || membershipType === 'MANAGER';
}

export function isResourcePortalMembership(membershipType?: string | null): boolean {
  return membershipType === 'RESOURCE';
}

export function assertPortalAccess(membershipType: string | null | undefined, portal: PortalType) {
  if (portal === 'manager') {
    if (!isManagerPortalMembership(membershipType)) {
      throw new ForbiddenError('This account must sign in through the Resource portal');
    }
    return;
  }
  if (portal === 'resource') {
    if (!isResourcePortalMembership(membershipType)) {
      throw new ForbiddenError('Managers and Primary Owners must sign in through the Manager portal');
    }
    return;
  }
  throw new ValidationError('Invalid authentication portal');
}

export function hashInviteToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateInviteToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  return {
    rawToken,
    tokenHash: hashInviteToken(rawToken),
  };
}

export function normalizeCompanySlug(rawInput: string): string {
  return rawInput
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function sanitizeCompany(company: any) {
  if (!company || typeof company !== 'object') {
    return null;
  }
  return {
    id: company.id !== undefined ? Number(company.id) : null,
    documentId: company.documentId ?? null,
    name: String(company.name ?? ''),
    slug: String(company.slug ?? ''),
    status: String(company.status ?? 'PENDING_ACTIVATION') as CompanyStatus,
    createdAt: company.createdAt ?? null,
    updatedAt: company.updatedAt ?? null,
  };
}

export function sanitizeCompanyMembership(membership: any) {
  if (!membership || typeof membership !== 'object') {
    return null;
  }
  return {
    id: membership.id !== undefined ? Number(membership.id) : null,
    documentId: membership.documentId ?? null,
    membershipType: String(membership.membershipType ?? '') as MembershipType,
    status: String(membership.status ?? 'ACTIVE') as MembershipStatus,
    displayName: String(membership.displayName ?? ''),
    designation: membership.designation ? String(membership.designation) : null,
    department: membership.department ? String(membership.department) : null,
    company: membership.company ? sanitizeCompany(membership.company) : null,
    user: membership.user
      ? {
          id: Number(membership.user.id),
          documentId: membership.user.documentId ?? null,
          email: String(membership.user.email ?? ''),
          blocked: Boolean(membership.user.blocked),
        }
      : null,
    createdAt: membership.createdAt ?? null,
    updatedAt: membership.updatedAt ?? null,
  };
}

export function sanitizeCompanyInvitation(invitation: any) {
  if (!invitation || typeof invitation !== 'object') {
    return null;
  }
  return {
    documentId: invitation.documentId ?? null,
    email: String(invitation.email ?? ''),
    invitedRole: String(invitation.invitedRole ?? 'RESOURCE') as InvitableRole,
    status: String(invitation.status ?? 'PENDING'),
    displayName: invitation.displayName ? String(invitation.displayName) : null,
    designation: invitation.designation ? String(invitation.designation) : null,
    department: invitation.department ? String(invitation.department) : null,
    expiresAt: invitation.expiresAt ?? null,
    acceptedAt: invitation.acceptedAt ?? null,
    company: invitation.company ? sanitizeCompany(invitation.company) : null,
    invitedBy: invitation.invitedBy
      ? {
          id: Number(invitation.invitedBy.id),
          documentId: invitation.invitedBy.documentId ?? null,
          email: String(invitation.invitedBy.email ?? ''),
        }
      : null,
    createdAt: invitation.createdAt ?? null,
  };
}

export function sanitizeV2SessionUser(user: any, membership: any) {
  if (!user || typeof user !== 'object') {
    return null;
  }
  const company = membership?.company ? sanitizeCompany(membership.company) : null;
  return {
    id: Number(user.id),
    documentId: user.documentId ?? null,
    email: String(user.email ?? ''),
    blocked: Boolean(user.blocked),
    role: user.role
      ? {
          id: Number(user.role.id),
          name: String(user.role.name ?? ''),
          type: user.role.type ? String(user.role.type) : null,
        }
      : null,
    membership: membership
      ? {
          documentId: membership.documentId ?? null,
          membershipType: String(membership.membershipType) as MembershipType,
          status: String(membership.status) as MembershipStatus,
          displayName: String(membership.displayName ?? ''),
          designation: membership.designation ? String(membership.designation) : null,
          department: membership.department ? String(membership.department) : null,
        }
      : null,
    company,
  };
}

export async function findMembershipForUser(strapi: any, userId: number) {
  return strapi.db.query(MEMBERSHIP_UID).findOne({
    where: { user: { id: Number(userId) } },
    populate: ['company', 'user'],
  });
}

export async function resolveAuthenticatedTenantContext(
  strapi: any,
  ctx: any,
  options?: { allowPendingActivation?: boolean }
) {
  const authUser = ctx?.state?.user;
  if (!authUser?.id) {
    throw new UnauthorizedError('Authentication required');
  }

  const user = await strapi.db.query(USER_UID).findOne({
    where: { id: Number(authUser.id) },
    populate: ['role'],
  });

  if (!user || user.blocked) {
    throw new ForbiddenError('Your user account is inactive or blocked');
  }

  const membership = await findMembershipForUser(strapi, user.id);
  if (!membership) {
    throw new ForbiddenError('No company membership is associated with this account');
  }

  if (membership.status !== 'ACTIVE') {
    throw new ForbiddenError('Your company membership has been deactivated');
  }

  if (!membership.company) {
    throw new ForbiddenError('Your company workspace is missing');
  }

  if (membership.company.status === 'INACTIVE') {
    throw new ForbiddenError('Your company workspace is currently inactive');
  }

  if (membership.company.status === 'PENDING_ACTIVATION' && !options?.allowPendingActivation) {
    throw new ForbiddenError('Company workspace is pending subscription activation');
  }

  if (!options?.allowPendingActivation) {
    const subscription = await strapi.db.query('api::subscription.subscription').findOne({
      where: { company: { id: membership.company.id } },
    });

    if (!subscription || subscription.status !== 'ACTIVE') {
      throw new ForbiddenError('Company subscription is inactive or expired');
    }

    if (subscription.expiryDate && new Date(subscription.expiryDate).getTime() <= Date.now()) {
      await strapi.documents('api::subscription.subscription').update({
        documentId: subscription.documentId,
        data: { status: 'EXPIRED' },
      }).catch(() => {});
      throw new ForbiddenError('Company subscription has expired');
    }
  }

  ctx.state.company = membership.company;
  ctx.state.membership = membership;
  ctx.state.tenantUser = user;

  return {
    user,
    membership,
    company: membership.company,
  };
}

export async function invalidateUserRefreshTokens(strapi: any, userId: number | string) {
  try {
    const sessionManager = (strapi as any).sessionManager;
    if (sessionManager && sessionManager.hasOrigin?.('users-permissions')) {
      await sessionManager('users-permissions').invalidateRefreshToken(String(userId));
    }
  } catch {
    // Best-effort revocation; active checks still block access immediately.
  }
}

export function hasManagerAuthority(actorMembership: any, entityWithManagers: any): boolean {
  if (!actorMembership) return false;
  if (isPrimaryOwnerMembership(actorMembership.membershipType)) return true;
  if (!isManagerPortalMembership(actorMembership.membershipType)) return false;

  const managers = Array.isArray(entityWithManagers?.managers) ? entityWithManagers.managers : [];
  return managers.some(
    (m: any) =>
      Number(m?.id) === Number(actorMembership.id) ||
      (actorMembership.documentId && m?.documentId === actorMembership.documentId)
  );
}

export function assertCanManageTeam(actorMembership: any, team: any) {
  if (!hasManagerAuthority(actorMembership, team)) {
    throw new ForbiddenError('You do not have authority to modify a team you do not manage');
  }
}

export function assertCanManageProject(actorMembership: any, project: any) {
  if (!hasManagerAuthority(actorMembership, project)) {
    throw new ForbiddenError('You do not have authority to modify a project you do not manage');
  }
}

export async function assertCanManageResource(
  strapi: any,
  companyId: number,
  actorMembership: any,
  resourceMembershipId: number
) {
  if (isPrimaryOwnerMembership(actorMembership?.membershipType)) return;
  if (!isManagerPortalMembership(actorMembership?.membershipType)) {
    throw new ForbiddenError('Only Primary Owner or Manager can manage resources');
  }

  const companyTeams = await strapi.db.query('api::team.team').findMany({
    where: { company: { id: companyId } },
    populate: { managers: true, members: true },
  });

  const managesResource = (companyTeams as any[]).some((team) => {
    const isManager = hasManagerAuthority(actorMembership, team);
    if (!isManager) return false;
    const members = Array.isArray(team.members) ? team.members : [];
    return members.some((m: any) => Number(m?.id) === Number(resourceMembershipId));
  });

  if (!managesResource) {
    throw new ForbiddenError('You can only allocate resources belonging to teams you manage');
  }
}
