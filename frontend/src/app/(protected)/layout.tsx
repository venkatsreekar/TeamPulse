import React from 'react';
import AppShell from '@/components/AppShell';
import { requireServerUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireServerUser();

  return <AppShell user={user}>{children}</AppShell>;
}
