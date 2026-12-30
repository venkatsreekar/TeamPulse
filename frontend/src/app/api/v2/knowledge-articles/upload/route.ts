import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { buildErrorResponse, verifyCsrfOrigin } from '@/lib/bff';
import { SESSION_COOKIE_NAME } from '@/lib/strapi';

const MAX_FILE_BYTES = 1024 * 1024 * 1024; // 1 GB

function getStrapiOrigin(): string {
  const apiUrl = process.env.STRAPI_API_URL || 'http://localhost:1337/api';
  return apiUrl.replace(/\/api\/?$/, '');
}

export async function POST(request: NextRequest) {
  const csrfError = verifyCsrfOrigin(request);
  if (csrfError) return csrfError;

  const cookieStore = await cookies();
  const jwt = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!jwt) {
    return buildErrorResponse('Authentication required', 401);
  }

  let incomingForm: FormData;
  try {
    incomingForm = await request.formData();
  } catch {
    return buildErrorResponse('Invalid file upload request', 400);
  }

  const files = incomingForm.getAll('files');
  if (files.length === 0) {
    return buildErrorResponse('Please select at least one file to upload', 400);
  }

  const outgoingForm = new FormData();
  for (const item of files) {
    if (!(item instanceof File)) continue;
    if (item.size > MAX_FILE_BYTES) {
      return buildErrorResponse(`File "${item.name}" exceeds the 1 GB limit`, 400);
    }
    outgoingForm.append('files', item, item.name);
  }

  const strapiOrigin = getStrapiOrigin();
  const res = await fetch(`${strapiOrigin}/api/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${jwt}`,
    },
    body: outgoingForm,
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      (payload && typeof payload === 'object' && 'error' in payload
        ? (payload as { error?: { message?: string } }).error?.message
        : null) || 'File upload failed';
    return buildErrorResponse(msg, res.status);
  }

  const uploaded = Array.isArray(payload) ? payload : [];
  const normalized = uploaded.map((f: Record<string, unknown>) => {
    const rawUrl = String(f.url ?? '');
    const absoluteUrl = rawUrl.startsWith('http') ? rawUrl : `${strapiOrigin}${rawUrl}`;
    return {
      id: Number(f.id),
      documentId: f.documentId ? String(f.documentId) : null,
      name: String(f.name ?? 'file'),
      ext: f.ext ? String(f.ext) : '',
      mime: String(f.mime ?? 'application/octet-stream'),
      size: Number(f.size ?? 0),
      url: absoluteUrl,
    };
  });

  return NextResponse.json({ data: normalized }, { status: 201 });
}
