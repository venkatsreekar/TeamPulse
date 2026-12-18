import { errors } from '@strapi/utils';
import { isPrimaryOwnerMembership, resolveAuthenticatedTenantContext } from '../utils/tenancy';

const { ForbiddenError } = errors;

export default async (policyContext: any) => {
  const { membership } = await resolveAuthenticatedTenantContext(strapi, policyContext, {
    allowPendingActivation: true,
  });
  if (!isPrimaryOwnerMembership(membership.membershipType)) {
    throw new ForbiddenError('Only the Primary Owner can manage company onboarding and billing');
  }
  return true;
};
