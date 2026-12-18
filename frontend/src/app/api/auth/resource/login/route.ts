import { NextRequest } from 'next/server';
import { buildErrorResponse, performStrapiLogin, verifyCsrfOrigin } from '@/lib/bff';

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

  return performStrapiLogin(identifier, password, 'resource');
}
