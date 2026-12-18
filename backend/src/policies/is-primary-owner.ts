import { errors } from '@strapi/utils';
import { isPrimaryOwnerMembership, resolveAuthenticatedTenantContext } from '../utils/tenancy';

const { ForbiddenError } = errors;

export default async (policyContext: any) => {
  const { membership } = await resolveAuthenticatedTenantContext(strapi, policyContext);
  if (!isPrimaryOwnerMembership(membership.membershipType)) {
    throw new ForbiddenError('Only the company Primary Owner can perform this action');
  }
  return true;
};
