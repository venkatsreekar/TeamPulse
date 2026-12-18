import { NextRequest, NextResponse } from 'next/server';
import type { PortalType, SanitizedUser } from '@/types/teampulse';
import {
  getSessionCookieOptions,
  REFRESH_COOKIE_MAX_AGE_SECONDS,
  REFRESH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  strapiServerFetch,
  type StrapiFetchResult,
} from './strapi';

interface StrapiLoginResponse {
  jwt: string;
  refreshToken?: string;
  user: SanitizedUser;
}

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

export function applySessionCookies(
  response: NextResponse,
  jwt: string,
  refreshToken?: string
) {
  response.cookies.set(SESSION_COOKIE_NAME, jwt, getSessionCookieOptions());
  if (refreshToken) {
    response.cookies.set(
      REFRESH_COOKIE_NAME,
      refreshToken,
      getSessionCookieOptions(REFRESH_COOKIE_MAX_AGE_SECONDS)
    );
  }
}

export function clearSessionCookies(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE_NAME, '', getSessionCookieOptions(0));
  response.cookies.set(REFRESH_COOKIE_NAME, '', getSessionCookieOptions(0));
}

export function buildErrorResponse(message: string, status: number, clearSession = false) {
  const response = NextResponse.json({ error: message }, { status });
  if (clearSession) {
    clearSessionCookies(response);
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
    const raw = result.data as Record<string, unknown> | null;
    const response = NextResponse.json(
      {
        error: result.errorMessage || 'Request failed',
        ...(raw && typeof raw.code === 'string' ? { code: raw.code } : {}),
        ...(raw && raw.details !== undefined ? { details: raw.details } : {}),
        ...(raw && raw.blockers !== undefined ? { blockers: raw.blockers } : {}),
      },
      { status: result.status }
    );
    if (shouldClear) {
      clearSessionCookies(response);
    }
    return response;
  }
  const response = NextResponse.json(result.data, { status: result.status });
  if (result.refreshedTokens?.jwt) {
    applySessionCookies(
      response,
      result.refreshedTokens.jwt,
      result.refreshedTokens.refreshToken
    );
  }
  return response;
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

/**
 * Authenticates credentials against Strapi and sets the HttpOnly session cookies on success.
 */
export async function performStrapiLogin(
  identifier: string,
  password: string,
  portal: PortalType = 'manager'
) {
  const result = await strapiServerFetch<StrapiLoginResponse>('/auth/local', {
    method: 'POST',
    body: { identifier, password, portal },
    skipCookieAuth: true,
  });

  if (!result.ok || !result.data?.jwt || !result.data?.user) {
    const message =
      result.status === 400
        ? result.errorMessage || 'Invalid email or password'
        : result.errorMessage || 'Authentication failed';
    return buildErrorResponse(message, result.status === 200 ? 401 : result.status);
  }

  if (result.data.user.blocked) {
    return buildErrorResponse('Your account has been deactivated by an administrator', 403);
  }

  const companyStatus = result.data.user.company?.status;
  const isOwnerPending =
    companyStatus === 'PENDING_ACTIVATION' &&
    result.data.user.membership?.membershipType === 'PRIMARY_OWNER';

  if (
    result.data.user.membership?.status !== 'ACTIVE' ||
    (!isOwnerPending && companyStatus !== 'ACTIVE')
  ) {
    return buildErrorResponse('Your company membership or workspace is inactive', 403);
  }

  const response = NextResponse.json({ user: result.data.user }, { status: 200 });
  applySessionCookies(
    response,
    result.data.jwt,
    result.issuedRefreshToken ?? result.data.refreshToken
  );
  return response;
}
