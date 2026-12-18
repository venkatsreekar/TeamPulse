import { NextRequest } from 'next/server';
import { buildErrorResponse, performStrapiLogin, verifyCsrfOrigin } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let payload: {
    token?: unknown;
    displayName?: unknown;
    email?: unknown;
    password?: unknown;
    designation?: unknown;
    department?: unknown;
  };
  try {
    payload = await request.json();
  } catch {
    return buildErrorResponse('Invalid request body', 400);
  }

  const token = typeof payload.token === 'string' ? payload.token.trim() : '';
  const displayName = typeof payload.displayName === 'string' ? payload.displayName.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = typeof payload.password === 'string' ? payload.password : '';
  const designation = typeof payload.designation === 'string' ? payload.designation.trim() : '';
  const department = typeof payload.department === 'string' ? payload.department.trim() : '';

  if (!token) {
    return buildErrorResponse('A valid company invitation token is required', 400);
  }
  if (!displayName || displayName.length < 2) {
    return buildErrorResponse('Full name must be at least 2 characters', 400);
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return buildErrorResponse('Please enter a valid email address', 400);
  }
  if (!password || password.length < 6) {
    return buildErrorResponse('Password must be at least 6 characters', 400);
  }

  const signupResult = await strapiServerFetch('/onboarding/resource-signup', {
    method: 'POST',
    body: {
      token,
      displayName,
      email,
      password,
      ...(designation ? { designation } : {}),
      ...(department ? { department } : {}),
    },
    skipCookieAuth: true,
  });

  if (!signupResult.ok) {
    return buildErrorResponse(
      signupResult.errorMessage || 'Unable to complete resource registration',
      signupResult.status === 200 ? 400 : signupResult.status
    );
  }

  return performStrapiLogin(email, password, 'resource');
}
