import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import {
  applySessionCookies,
  buildErrorResponse,
  verifyCsrfOrigin,
} from '@/lib/bff';
import { REFRESH_COOKIE_NAME, refreshStrapiSession } from '@/lib/strapi';

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;
  if (!refreshToken) {
    return buildErrorResponse('Refresh token missing', 401, true);
  }

  const result = await refreshStrapiSession(refreshToken);
  if (!result.ok || !result.data?.jwt) {
    return buildErrorResponse(result.errorMessage || 'Session refresh failed', 401, true);
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  applySessionCookies(response, result.data.jwt, result.data.refreshToken);
  return response;
}
