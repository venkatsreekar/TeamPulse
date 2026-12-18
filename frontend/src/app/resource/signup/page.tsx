import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import PortalAuthView from '@/components/PortalAuthView';
import { getServerSessionUser } from '@/lib/auth';
import { getDefaultPostAuthRoute } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function ResourceSignupPage() {
  const user = await getServerSessionUser();
  if (user) {
    redirect(getDefaultPostAuthRoute(user));
  }
  return (
    <Suspense>
      <PortalAuthView variant="resource-signup" />
    </Suspense>
  );
}
