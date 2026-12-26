import 'server-only';
import { NextResponse } from 'next/server';
import { currentUser, type SessionUser } from '@/lib/server/auth';
import { hasDatabase } from '@/lib/server/db';
import { fail } from './http';

export const privateJson = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** Rotas que exigem conta. */
export async function withUser(req: Request, run: (user: SessionUser) => Promise<Response>): Promise<Response> {
  if (!hasDatabase()) return fail(503, 'ACCOUNTS_NOT_CONFIGURED', 'Este servidor ainda não tem contas.');
  try {
    const user = await currentUser(req);
    return user ? await run(user) : fail(401, 'UNAUTHENTICATED', 'Entre na sua conta para continuar.');
  } catch (e) {
    console.error('[conta]', e);
    return fail(500, 'SERVER_ERROR', 'Algo falhou no servidor. Tente de novo.');
  }
}
export async function jsonBody(req: Request): Promise<unknown> { try { return await req.json(); } catch { return null; } }
