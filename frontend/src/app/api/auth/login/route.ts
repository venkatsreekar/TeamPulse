import { NextRequest, NextResponse } from 'next/server';
import { buildErrorResponse, verifyCsrfOrigin } from '@/lib/bff';
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  strapiServerFetch,
} from '@/lib/strapi';
import type { SanitizedUser } from '@/types/teampulse';

interface StrapiLoginResponse {
  jwt: string;
  user: SanitizedUser;
}

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let payload: { identifier?: unknown; password?: unknown };
  try {
    payload = await request.json();
  } catch {
    return buildErrorResponse('Invalid request body', 400);
  }

  const identifier = typeof payload.identifier === 'string' ? payload.identifier.trim() : '';
  const password = typeof payload.password === 'string' ? payload.password : '';

  if (!identifier || !password) {
    return buildErrorResponse('Email and password are required', 400);
  }

  const result = await strapiServerFetch<StrapiLoginResponse>('/auth/local', {
    method: 'POST',
    body: { identifier, password },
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

  if (!result.data.user.role?.name) {
    return buildErrorResponse('Your account does not have an assigned application role', 403);
  }

  const response = NextResponse.json({ user: result.data.user }, { status: 200 });
  response.cookies.set(SESSION_COOKIE_NAME, result.data.jwt, getSessionCookieOptions());
  return response;
}
