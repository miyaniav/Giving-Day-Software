import { NextResponse } from 'next/server';
import { getPlaidConfig } from '@/lib/plaid-server';

export async function GET() {
  const config = getPlaidConfig();
  return NextResponse.json({
    configured: config.configured,
    environment: config.env,
  });
}
