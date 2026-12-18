import { proxyAuthenticatedGet } from '@/lib/bff';

export async function GET() {
  return proxyAuthenticatedGet('/subscriptions/current');
}
