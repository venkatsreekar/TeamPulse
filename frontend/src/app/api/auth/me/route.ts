import { forwardStrapiResponse } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';
import type { SanitizedUser } from '@/types/teampulse';

export async function GET() {
  const result = await strapiServerFetch<SanitizedUser>('/users/me', { method: 'GET' });
  return forwardStrapiResponse(result, { clearSessionOnForbidden: true });
}
