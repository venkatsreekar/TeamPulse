import { redirect } from 'next/navigation';
import ManagerSettingsView from '@/components/ManagerSettingsView';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ManagerSettingsPage() {
  const user = await requireServerUser();
  if (
    user.membership?.membershipType !== 'MANAGER' &&
    user.membership?.membershipType !== 'PRIMARY_OWNER'
  ) {
    redirect('/resource/dashboard');
  }

  return <ManagerSettingsView user={user} />;
}
