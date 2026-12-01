import { errors } from '@strapi/utils';
import { isDeveloper, requireActiveUser } from '../utils/roles';

const { ForbiddenError } = errors;

export default async (policyContext: any) => {
  const user = requireActiveUser(policyContext);
  if (!isDeveloper(user)) {
    throw new ForbiddenError('Only Developer can perform this action');
  }
  return true;
};
