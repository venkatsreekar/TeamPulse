import { NextRequest } from 'next/server';
import { proxyAuthenticatedGet } from '@/lib/bff';

export async function GET(request: NextRequest) {
  return proxyAuthenticatedGet('/task-assignments/current-work', request.nextUrl.searchParams);
}
