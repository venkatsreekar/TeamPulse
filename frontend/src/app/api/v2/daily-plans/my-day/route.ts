import { NextRequest } from 'next/server';
import { proxyAuthenticatedGet } from '@/lib/bff';

export async function GET(request: NextRequest) {
  return proxyAuthenticatedGet('/daily-plans/my-day', request.nextUrl.searchParams);
}
