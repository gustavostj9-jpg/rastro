import { NextResponse } from 'next/server';
import { hasDatabase } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

/** O que este servidor oferece. O app esconde o que não existe em vez de mostrar botões que falham. */
export const GET = () => NextResponse.json(
  { accounts: hasDatabase(), google: hasDatabase() && !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET },
  { headers: { 'Cache-Control': 'no-store' } });
