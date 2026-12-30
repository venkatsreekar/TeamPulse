import { NextRequest, NextResponse } from 'next/server';
import { forwardStrapiResponse, verifyCsrfOrigin } from '@/lib/bff';
import { strapiServerFetch } from '@/lib/strapi';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { documentId } = await context.params;
  const result = await strapiServerFetch(
    `/daily-plans/${encodeURIComponent(documentId)}/revise`,
    {
      method: 'PATCH',
      body,
    }
  );
  return forwardStrapiResponse(result);
}
