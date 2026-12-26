import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';

export const fail = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store' } });

/** Dados públicos: cache na CDN, com resposta antiga servida se a fonte falhar. */
export const publicJson = (data: unknown, sMaxAge: number) =>
  NextResponse.json(data, {
    headers: { 'Cache-Control': `public, max-age=0, s-maxage=${sMaxAge}, stale-while-revalidate=${sMaxAge * 4}` },
  });

export const latSchema = z.coerce.number().min(-90).max(90);
export const lonSchema = z.coerce.number().min(-180).max(180);
export const bboxSchema = z.string().transform((s, ctx) => {
  const p = s.split(',').map(Number);
  const [w, so, e, n] = p;
  if (p.length !== 4 || p.some((v) => !Number.isFinite(v)) || w! >= e! || so! >= n! || Math.abs(so!) > 90 || Math.abs(n!) > 90 || Math.abs(w!) > 180 || Math.abs(e!) > 180) {
    ctx.addIssue({ code: 'custom', message: 'bbox deve ser oeste,sul,leste,norte' });
    return z.NEVER;
  }
  if (e! - w! > 0.8 || n! - so! > 0.8) {
    ctx.addIssue({ code: 'custom', message: 'Área grande demais' });
    return z.NEVER;
  }
  return [w!, so!, e!, n!] as [number, number, number, number];
});

export function parse<T extends z.ZodType>(schema: T, input: unknown):
  | { ok: true; data: z.infer<T> } | { ok: false; response: NextResponse } {
  const r = schema.safeParse(input);
  return r.success
    ? { ok: true, data: r.data }
    : { ok: false, response: fail(400, 'BAD_REQUEST', r.error.issues.map((i) => i.message).join('; ')) };
}

export async function guard(run: () => Promise<Response>): Promise<Response> {
  try { return await run(); } catch (e) {
    console.error('[api]', e);
    return fail(502, 'SOURCE_UNAVAILABLE', 'Fonte de dados indisponível. Os dados salvos no aparelho continuam válidos.');
  }
}
