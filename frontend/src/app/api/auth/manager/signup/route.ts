import { buildErrorResponse } from '@/lib/bff';

export async function POST() {
  return buildErrorResponse(
    'Company creation is disabled. This is a single internal team workspace.',
    410
  );
}
