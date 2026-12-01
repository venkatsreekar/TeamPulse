import { NextRequest, NextResponse } from 'next/server';
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  strapiServerFetch,
  type StrapiFetchResult,
} from './strapi';

export function verifyCsrfOrigin(request: NextRequest): NextResponse | null {
  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite === 'cross-site') {
    return NextResponse.json({ error: 'Cross-site request blocked (CSRF)' }, { status: 403 });
  }

  const rawHost =
    request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
  const expectedHost = rawHost.split(',')[0].trim().toLowerCase();

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (!expectedHost || originHost !== expectedHost) {
        return NextResponse.json({ error: 'Invalid request origin (CSRF)' }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: 'Invalid request origin (CSRF)' }, { status: 403 });
    }
  } else {
    const referer = request.headers.get('referer');
    if (referer) {
      try {
        const refererHost = new URL(referer).host.toLowerCase();
        if (!expectedHost || refererHost !== expectedHost) {
          return NextResponse.json({ error: 'Invalid request referer (CSRF)' }, { status: 403 });
        }
      } catch {
        return NextResponse.json({ error: 'Invalid request referer (CSRF)' }, { status: 403 });
      }
    }
  }

  return null;
}

export function buildErrorResponse(message: string, status: number, clearSession = false) {
  const response = NextResponse.json({ error: message }, { status });
  if (clearSession) {
    response.cookies.set(SESSION_COOKIE_NAME, '', getSessionCookieOptions(0));
  }
  return response;
}

export function forwardStrapiResponse<T>(
  result: StrapiFetchResult<T>,
  options?: { clearSessionOnForbidden?: boolean }
) {
  if (!result.ok) {
    const shouldClear =
      result.status === 401 ||
      (Boolean(options?.clearSessionOnForbidden) && result.status === 403);
    return buildErrorResponse(
      result.errorMessage || 'Request failed',
      result.status,
      shouldClear
    );
  }
  return NextResponse.json(result.data, { status: result.status });
}

export async function proxyAuthenticatedGet(
  strapiPath: string,
  searchParams?: URLSearchParams
) {
  const qs = searchParams?.toString();
  const fullPath = qs ? `${strapiPath}?${qs}` : strapiPath;
  const result = await strapiServerFetch(fullPath, { method: 'GET' });
  return forwardStrapiResponse(result);
}
