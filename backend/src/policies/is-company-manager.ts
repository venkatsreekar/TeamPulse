import { errors } from '@strapi/utils';
import { isManagerPortalMembership, resolveAuthenticatedTenantContext } from '../utils/tenancy';

const { ForbiddenError } = errors;

export default async (policyContext: any) => {
  const { membership } = await resolveAuthenticatedTenantContext(strapi, policyContext);
  if (!isManagerPortalMembership(membership.membershipType)) {
    throw new ForbiddenError('Only Primary Owner or Manager can perform this action');
  }
  return true;
};
