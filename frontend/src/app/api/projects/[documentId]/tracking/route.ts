import { NextRequest } from 'next/server';
import { proxyAuthenticatedGet } from '@/lib/bff';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await context.params;
  return proxyAuthenticatedGet(`/projects/${encodeURIComponent(documentId)}/tracking`);
}
