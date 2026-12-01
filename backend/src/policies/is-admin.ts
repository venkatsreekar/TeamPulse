import { errors } from '@strapi/utils';
import { isAdmin, requireActiveUser } from '../utils/roles';

const { ForbiddenError } = errors;

export default async (policyContext: any) => {
  const user = requireActiveUser(policyContext);
  if (!isAdmin(user)) {
    throw new ForbiddenError('Only Admin can perform this action');
  }
  return true;
};
