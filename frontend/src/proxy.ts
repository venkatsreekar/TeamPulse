import { NextRequest, NextResponse } from 'next/server';
import {
  getSessionCookieOptions,
  isJwtExpiredOrNearExpiry,
  REFRESH_COOKIE_MAX_AGE_SECONDS,
  REFRESH_COOKIE_NAME,
  refreshStrapiSession,
  SESSION_COOKIE_NAME,
} from '@/lib/strapi';

function buildUpdatedCookieHeader(
  request: NextRequest,
  updates: Record<string, string>
): string {
  const map = new Map<string, string>();
  for (const cookie of request.cookies.getAll()) {
    map.set(cookie.name, cookie.value);
  }
  for (const [name, value] of Object.entries(updates)) {
    map.set(name, value);
  }
  return Array.from(map.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

export async function proxy(request: NextRequest) {
  const jwt = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE_NAME)?.value;

  // Only attempt proactive refresh when access JWT is missing/expired and a refresh token exists
  if (!refreshToken || (jwt && !isJwtExpiredOrNearExpiry(jwt))) {
    return NextResponse.next();
  }

  const refreshResult = await refreshStrapiSession(refreshToken);
  if (!refreshResult.ok || !refreshResult.data?.jwt) {
    const response = NextResponse.next();
    response.cookies.set(SESSION_COOKIE_NAME, '', getSessionCookieOptions(0));
    response.cookies.set(REFRESH_COOKIE_NAME, '', getSessionCookieOptions(0));
    return response;
  }

  const nextJwt = refreshResult.data.jwt;
  const nextRefresh = refreshResult.data.refreshToken ?? refreshToken;

  // Forward refreshed cookies to downstream Server Components in the same request
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(
    'cookie',
    buildUpdatedCookieHeader(request, {
      [SESSION_COOKIE_NAME]: nextJwt,
      [REFRESH_COOKIE_NAME]: nextRefresh,
    })
  );

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.cookies.set(SESSION_COOKIE_NAME, nextJwt, getSessionCookieOptions());
  response.cookies.set(
    REFRESH_COOKIE_NAME,
    nextRefresh,
    getSessionCookieOptions(REFRESH_COOKIE_MAX_AGE_SECONDS)
  );

  return response;
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico).*)',
  ],
};
