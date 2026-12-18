import { NextRequest } from 'next/server';
import { forwardStrapiResponse, verifyCsrfOrigin } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const { documentId } = await context.params;
  const result = await strapiServerFetch(
    `/company/invitations/${encodeURIComponent(documentId)}/revoke`,
    {
      method: 'POST',
    }
  );
  return forwardStrapiResponse(result);
}
