import { NextRequest } from 'next/server';
import { forwardStrapiResponse, proxyAuthenticatedGet, verifyCsrfOrigin } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await context.params;
  return proxyAuthenticatedGet(`/company/members/${encodeURIComponent(documentId)}`);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const { documentId } = await context.params;
  const result = await strapiServerFetch(`/company/members/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
  });
  return forwardStrapiResponse(result);
}
