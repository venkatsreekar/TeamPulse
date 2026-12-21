import { NextRequest } from 'next/server';
import { forwardStrapiResponse, verifyCsrfOrigin } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const result = await strapiServerFetch('/issue-notifications/read-all', {
    method: 'POST',
    body: {},
  });
  return forwardStrapiResponse(result);
}
