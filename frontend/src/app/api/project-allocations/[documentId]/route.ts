import { NextRequest } from 'next/server';
import {
  buildErrorResponse,
  forwardStrapiResponse,
  proxyAuthenticatedGet,
  verifyCsrfOrigin,
} from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
) {
  const { documentId } = await context.params;
  return proxyAuthenticatedGet(`/project-allocations/${encodeURIComponent(documentId)}`);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const { documentId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return buildErrorResponse('Invalid request body', 400);
  }

  const result = await strapiServerFetch(
    `/project-allocations/${encodeURIComponent(documentId)}`,
    {
      method: 'PATCH',
      body,
    }
  );
  return forwardStrapiResponse(result);
}
