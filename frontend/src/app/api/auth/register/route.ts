import { NextRequest } from 'next/server';
import { buildErrorResponse, performStrapiLogin, verifyCsrfOrigin } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let payload: {
    displayName?: unknown;
    email?: unknown;
    password?: unknown;
    designation?: unknown;
    department?: unknown;
    role?: unknown;
  };
  try {
    payload = await request.json();
  } catch {
    return buildErrorResponse('Invalid request body', 400);
  }

  const displayName = typeof payload.displayName === 'string' ? payload.displayName.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = typeof payload.password === 'string' ? payload.password : '';
  const designation = typeof payload.designation === 'string' ? payload.designation.trim() : '';
  const department = typeof payload.department === 'string' ? payload.department.trim() : '';
  const role = payload.role === 'Tester' ? 'Tester' : 'Developer';

  if (displayName.length < 2) {
    return buildErrorResponse('Full name must be at least 2 characters', 400);
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return buildErrorResponse('Please enter a valid email address', 400);
  }
  if (password.length < 6) {
    return buildErrorResponse('Password must be at least 6 characters', 400);
  }

  const regResult = await strapiServerFetch('/auth/local/register', {
    method: 'POST',
    body: {
      displayName,
      email,
      password,
      role,
      ...(designation ? { designation } : {}),
      ...(department ? { department } : {}),
    },
    skipCookieAuth: true,
  });

  if (!regResult.ok) {
    return buildErrorResponse(
      regResult.errorMessage || 'Unable to create account',
      regResult.status >= 400 ? regResult.status : 400
    );
  }

  return performStrapiLogin(email, password);
}
