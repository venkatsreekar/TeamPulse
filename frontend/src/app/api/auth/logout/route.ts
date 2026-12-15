import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookies, verifyCsrfOrigin } from '@/lib/bff';
import { REFRESH_COOKIE_NAME, strapiServerFetch } from '@/lib/strapi';

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;
  if (refreshToken) {
    await strapiServerFetch('/auth/logout', {
      method: 'POST',
      body: { refreshToken },
      skipRefresh: true,
    });
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearSessionCookies(response);
  return response;
}
