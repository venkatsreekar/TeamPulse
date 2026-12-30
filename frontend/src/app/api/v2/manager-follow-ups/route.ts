import { NextRequest, NextResponse } from 'next/server';
import { forwardStrapiResponse, proxyAuthenticatedGet, verifyCsrfOrigin } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function GET(request: NextRequest) {
  return proxyAuthenticatedGet('/manager-follow-ups', request.nextUrl.searchParams);
}

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const result = await strapiServerFetch('/manager-follow-ups', {
    method: 'POST',
    body,
  });
  return forwardStrapiResponse(result);
}
