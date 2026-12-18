import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { SESSION_COOKIE_NAME, strapiServerFetch } from './strapi';
import type { SanitizedUser } from '@/types/teampulse';

export async function getServerSessionUser(): Promise<SanitizedUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  const res = await strapiServerFetch<SanitizedUser>('/users/me', {
    jwt: token,
    skipRefresh: true,
  });

  if (!res.ok || !res.data || res.data.blocked || res.data.membership?.status !== 'ACTIVE') {
    return null;
  }

  const companyStatus = res.data.company?.status;
  const isOwnerPending =
    companyStatus === 'PENDING_ACTIVATION' &&
    res.data.membership?.membershipType === 'PRIMARY_OWNER';

  if (!isOwnerPending && companyStatus !== 'ACTIVE') {
    return null;
  }

  return res.data;
}

export async function requireServerUser(): Promise<SanitizedUser> {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/login');
  }
  return user;
}
