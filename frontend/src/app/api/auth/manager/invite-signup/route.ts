import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Manager invitations are disabled. Each workspace supports exactly one Manager.' },
    { status: 410 }
  );
}
