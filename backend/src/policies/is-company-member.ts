import { resolveAuthenticatedTenantContext } from '../utils/tenancy';

export default async (policyContext: any) => {
  await resolveAuthenticatedTenantContext(strapi, policyContext);
  return true;
};
