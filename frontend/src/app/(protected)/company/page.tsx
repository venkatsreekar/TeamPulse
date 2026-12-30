import { redirect } from 'next/navigation';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function CompanyPage() {
  const user = await requireServerUser();
  if (
    user.membership?.membershipType === 'MANAGER' ||
    user.membership?.membershipType === 'PRIMARY_OWNER'
  ) {
    redirect('/manager/settings');
  }
  redirect('/resource/dashboard');
}
