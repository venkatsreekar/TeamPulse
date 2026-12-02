import { NextRequest } from 'next/server';
import { proxyAuthenticatedGet } from '@/lib/bff';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return proxyAuthenticatedGet(`/team-members/${encodeURIComponent(id)}`);
}
