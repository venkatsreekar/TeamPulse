import { NextRequest } from 'next/server';
import { forwardStrapiResponse } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function GET(request: NextRequest) {
  const qs = request.nextUrl.searchParams.toString();
  const result = await strapiServerFetch(
    `/company/invitations/validate${qs ? `?${qs}` : ''}`,
    {
      method: 'GET',
      skipCookieAuth: true,
    }
  );
  return forwardStrapiResponse(result);
}
