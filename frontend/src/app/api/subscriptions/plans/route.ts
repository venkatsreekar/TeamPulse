import { forwardStrapiResponse } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function GET() {
  const result = await strapiServerFetch('/subscriptions/plans', {
    method: 'GET',
    skipCookieAuth: true,
  });
  return forwardStrapiResponse(result);
}
