import { proxyAuthenticatedGet } from '@/lib/bff';

export const dynamic = 'force-dynamic';

export async function GET() {
  const res = await proxyAuthenticatedGet('/dashboard/resource');
  res.headers.set('Cache-Control', 'no-store, private, max-age=0');
  return res;
}
