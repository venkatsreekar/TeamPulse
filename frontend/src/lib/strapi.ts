import { cookies } from 'next/headers';

export const SESSION_COOKIE_NAME = 'teampulse_jwt';
export const REFRESH_COOKIE_NAME = 'teampulse_refresh';
export const SESSION_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 12; // Matches Strapi accessTokenLifespan (12h)
export const REFRESH_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // Matches Strapi maxSessionLifespan (7d)

export function isJwtExpiredOrNearExpiry(token: string | undefined | null, skewSeconds = 30): boolean {
  if (!token) return true;
  const parts = token.split('.');
  if (parts.length !== 3) return true;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(json) as { exp?: unknown };
    if (typeof payload.exp !== 'number') return true;
    const nowSeconds = Math.floor(Date.now() / 1000);
    return payload.exp <= nowSeconds + skewSeconds;
  } catch {
    return true;
  }
}

export async function refreshStrapiSession(
  refreshToken: string
): Promise<StrapiFetchResult<RefreshedSessionTokens>> {
  const baseUrl = getStrapiApiUrl();
  const refreshResult = await executeStrapiRequest<{ jwt?: string; refreshToken?: string }>(
    `${baseUrl}/auth/refresh`,
    {
      method: 'POST',
      body: { refreshToken },
    }
  );

  if (!refreshResult.ok || !refreshResult.data?.jwt) {
    return {
      ok: false,
      status: refreshResult.status || 401,
      data: null,
      errorMessage: refreshResult.errorMessage || 'Session refresh failed',
    };
  }

  const nextJwt = refreshResult.data.jwt;
  const nextRefresh =
    refreshResult.issuedRefreshToken ?? refreshResult.data.refreshToken ?? refreshToken;

  return {
    ok: true,
    status: 200,
    data: {
      jwt: nextJwt,
      refreshToken: nextRefresh,
    },
    errorMessage: null,
    refreshedTokens: {
      jwt: nextJwt,
      refreshToken: nextRefresh,
    },
  };
}

const DEFAULT_STRAPI_API_URL = 'http://localhost:1337/api';

export function getStrapiApiUrl(): string {
  const configured = process.env.STRAPI_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_STRAPI_API_URL;
  return base.replace(/\/+$/, '');
}

export function getSessionCookieOptions(maxAgeSeconds = SESSION_COOKIE_MAX_AGE_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: maxAgeSeconds,
  };
}

export interface RefreshedSessionTokens {
  jwt: string;
  refreshToken?: string;
}

export interface StrapiFetchResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  errorMessage: string | null;
  issuedRefreshToken?: string;
  refreshedTokens?: RefreshedSessionTokens;
}

function extractStrapiRefreshCookie(response: Response): string | undefined {
  const rawList =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : response.headers.get('set-cookie')
        ? [response.headers.get('set-cookie') as string]
        : [];
  for (const item of rawList) {
    const first = item.split(';')[0]?.trim() ?? '';
    if (first.startsWith('strapi_up_refresh=')) {
      const value = first.slice('strapi_up_refresh='.length).trim();
      if (value && value.toLowerCase() !== 'deleted') {
        return decodeURIComponent(value);
      }
    }
  }
  return undefined;
}

interface RawStrapiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  jwt?: string | null;
}

async function executeStrapiRequest<T>(
  url: string,
  options: RawStrapiRequestOptions
): Promise<StrapiFetchResult<T>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.jwt) {
    headers.Authorization = `Bearer ${options.jwt}`;
  }

  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });

    const text = await response.text();
    let parsed: Record<string, unknown> | null = null;
    if (text) {
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const errorObj =
        parsed && typeof parsed.error === 'object' && parsed.error !== null
          ? (parsed.error as Record<string, unknown>)
          : null;
      const errorMessage =
        (typeof errorObj?.message === 'string' && errorObj.message) ||
        (typeof parsed?.message === 'string' && parsed.message) ||
        `Request failed with status ${response.status}`;
      return {
        ok: false,
        status: response.status,
        data: parsed as T | null,
        errorMessage,
      };
    }

    const bodyRefreshToken =
      parsed && typeof parsed.refreshToken === 'string' ? parsed.refreshToken : undefined;
    const issuedRefreshToken = bodyRefreshToken || extractStrapiRefreshCookie(response);

    return {
      ok: true,
      status: response.status,
      data: parsed as T,
      errorMessage: null,
      issuedRefreshToken,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to reach TeamPulse backend';
    return {
      ok: false,
      status: 503,
      data: null,
      errorMessage: message.includes('fetch') ? 'Unable to reach TeamPulse backend server' : message,
    };
  }
}

export async function strapiServerFetch<T = unknown>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    jwt?: string | null;
    skipCookieAuth?: boolean;
    skipRefresh?: boolean;
  }
): Promise<StrapiFetchResult<T>> {
  const baseUrl = getStrapiApiUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;

  let token = options?.jwt ?? null;
  let refreshToken: string | null = null;
  if (!options?.skipCookieAuth) {
    const cookieStore = await cookies();
    if (!token) {
      token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
    }
    if (!options?.skipRefresh) {
      refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value ?? null;
    }
  }

  const firstAttempt = await executeStrapiRequest<T>(url, {
    method: options?.method,
    body: options?.body,
    jwt: token,
  });

  if (
    firstAttempt.status === 401 &&
    !options?.skipCookieAuth &&
    !options?.skipRefresh &&
    refreshToken
  ) {
    const refreshResult = await refreshStrapiSession(refreshToken);

    if (refreshResult.ok && refreshResult.data?.jwt) {
      const nextJwt = refreshResult.data.jwt;
      const nextRefresh = refreshResult.data.refreshToken;
      const retried = await executeStrapiRequest<T>(url, {
        method: options?.method,
        body: options?.body,
        jwt: nextJwt,
      });
      return {
        ...retried,
        refreshedTokens: {
          jwt: nextJwt,
          refreshToken: nextRefresh,
        },
      };
    }
  }

  return firstAttempt;
}
