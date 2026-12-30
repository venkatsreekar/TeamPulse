import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Subscriptions and demo payments have been retired.' },
    { status: 410 }
  );
}
