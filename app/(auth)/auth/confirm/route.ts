import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabase } from '@/lib/supabase';
export async function GET(request: NextRequest) {
  const token = z.string().regex(/^[A-Za-z0-9_-]{16,256}$/).safeParse(request.nextUrl.searchParams.get('token_hash'));
  const client = await getSupabase();
  // Relative redirects never trust a Host header or accept a caller-controlled destination.
  if (client && token.success) {
    const { error } = await client.auth.verifyOtp({ type: 'recovery', token_hash: token.data });
    if (!error) return new NextResponse(null, { status: 303, headers: { Location: '/reset/update', 'Cache-Control': 'no-store' } });
  }
  return new NextResponse(null, { status: 303, headers: { Location: '/reset?expired=1', 'Cache-Control': 'no-store' } });
}
