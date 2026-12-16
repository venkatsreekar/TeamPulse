import { errors } from '@strapi/utils';
import { isDeveloperOrTester, requireActiveUser } from '../utils/roles';

const { ForbiddenError } = errors;

export default async (policyContext: any) => {
  const user = requireActiveUser(policyContext);
  if (!isDeveloperOrTester(user)) {
    throw new ForbiddenError('Only Developers or Testers can perform this action');
  }
  return true;
};
