import { cookies } from 'next/headers';

export const SESSION_COOKIE_NAME = 'teampulse_jwt';

const DEFAULT_STRAPI_API_URL = 'http://localhost:1337/api';

export function getStrapiApiUrl(): string {
  const configured = process.env.STRAPI_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_STRAPI_API_URL;
  return base.replace(/\/+$/, '');
}

export function getSessionCookieOptions(maxAgeSeconds = 60 * 60 * 24) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: maxAgeSeconds,
  };
}

export interface StrapiFetchResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  errorMessage: string | null;
}

export async function strapiServerFetch<T = unknown>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH';
    body?: unknown;
    jwt?: string | null;
    skipCookieAuth?: boolean;
  }
): Promise<StrapiFetchResult<T>> {
  const baseUrl = getStrapiApiUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${baseUrl}${normalizedPath}`;

  let token = options?.jwt ?? null;
  if (!token && !options?.skipCookieAuth) {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetch(url, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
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

    return {
      ok: true,
      status: response.status,
      data: parsed as T,
      errorMessage: null,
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
