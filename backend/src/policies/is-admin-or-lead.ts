import { errors } from '@strapi/utils';
import { isAdminOrLead, requireActiveUser } from '../utils/roles';

const { ForbiddenError } = errors;

export default async (policyContext: any) => {
  const user = requireActiveUser(policyContext);
  if (!isAdminOrLead(user)) {
    throw new ForbiddenError('Only Admin or Team Lead can perform this action');
  }
  return true;
};
