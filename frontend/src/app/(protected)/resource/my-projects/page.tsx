import { redirect } from 'next/navigation';
import { getServerSessionUser } from '@/lib/auth';
import ResourceMyProjectsView from '@/components/ResourceMyProjectsView';

export default async function ResourceMyProjectsPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/resource/login');
  if (user.membership?.membershipType !== 'RESOURCE') redirect('/manager/dashboard');
  return <ResourceMyProjectsView />;
}
