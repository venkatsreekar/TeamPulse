import { NextRequest } from 'next/server';
import { forwardStrapiResponse, verifyCsrfOrigin } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const { id } = await context.params;
  const result = await strapiServerFetch(`/team-members/${encodeURIComponent(id)}/deactivate`, {
    method: 'PATCH',
  });
  return forwardStrapiResponse(result);
}
