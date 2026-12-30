import { NextRequest } from 'next/server';
import { proxyAuthenticatedGet } from '@/lib/bff';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ membershipDocumentId: string }> }
) {
  const { membershipDocumentId } = await context.params;
  return proxyAuthenticatedGet(
    `/daily-plans/resource/${encodeURIComponent(membershipDocumentId)}`,
    request.nextUrl.searchParams
  );
}
