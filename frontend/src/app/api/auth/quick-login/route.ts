import { NextRequest } from 'next/server';
import { buildErrorResponse, performStrapiLogin, verifyCsrfOrigin } from '@/lib/bff';
import { getDemoProfileCredentials, isDemoQuickLoginEnabled } from '@/lib/demo-profiles';

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  if (!isDemoQuickLoginEnabled()) {
    return buildErrorResponse('Quick profile login is disabled in this environment', 403);
  }

  let payload: { profileKey?: unknown };
  try {
    payload = await request.json();
  } catch {
    return buildErrorResponse('Invalid request body', 400);
  }

  const profileKey = typeof payload.profileKey === 'string' ? payload.profileKey.trim() : '';
  const credentials = getDemoProfileCredentials(profileKey);
  if (!credentials) {
    return buildErrorResponse('Requested demo profile is not configured', 400);
  }

  return performStrapiLogin(credentials.email, credentials.password);
}
