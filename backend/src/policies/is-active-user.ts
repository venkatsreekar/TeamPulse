import { requireActiveUser } from '../utils/roles';

export default async (policyContext: any) => {
  requireActiveUser(policyContext);
  return true;
};
