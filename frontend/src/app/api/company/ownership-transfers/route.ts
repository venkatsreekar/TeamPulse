import { NextRequest } from 'next/server';
import {
  buildErrorResponse,
  forwardStrapiResponse,
  proxyAuthenticatedGet,
  verifyCsrfOrigin,
} from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function GET() {
  return proxyAuthenticatedGet('/company/ownership-transfers');
}

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return buildErrorResponse('Invalid request body', 400);
  }

  const result = await strapiServerFetch('/company/ownership-transfers', {
    method: 'POST',
    body,
  });
  return forwardStrapiResponse(result);
}
