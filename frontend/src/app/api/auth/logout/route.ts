import { NextRequest, NextResponse } from 'next/server';
import { verifyCsrfOrigin } from '@/lib/bff';
import { getSessionCookieOptions, SESSION_COOKIE_NAME } from '@/lib/strapi';

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const response = NextResponse.json({ ok: true }, { status: 200 });
  response.cookies.set(SESSION_COOKIE_NAME, '', getSessionCookieOptions(0));
  return response;
}
