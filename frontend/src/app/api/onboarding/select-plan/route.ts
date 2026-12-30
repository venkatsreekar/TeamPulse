import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Subscriptions have been retired. Workspaces are active immediately.' },
    { status: 410 }
  );
}
