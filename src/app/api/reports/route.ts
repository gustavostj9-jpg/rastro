import { fail, parse } from '@/lib/api/http';
import { privateJson, withUser } from '@/lib/api/user';
import { MAX_PHOTOS } from '@/lib/community/types';
import { currentUser } from '@/lib/server/auth';
import { hasDatabase } from '@/lib/server/db';
import { cleanPhoto, MAX_UPLOAD_BYTES } from '@/lib/server/photos';
import { createReport, DAILY_LIMIT, listReports, reportSchema, TRAIL_ID } from '@/lib/server/reports';

export const maxDuration = 30;

export async function GET(req: Request) {
  if (!hasDatabase()) return fail(503, 'ACCOUNTS_NOT_CONFIGURED', 'Este servidor ainda não recebe avisos.');
  const trailId = new URL(req.url).searchParams.get('trailId') ?? '';
  if (!TRAIL_ID.test(trailId)) return fail(400, 'BAD_REQUEST', 'Trilha inválida');
  try {
    return privateJson({ reports: await listReports(trailId, (await currentUser(req))?.id ?? null) });
  } catch (e) {
    console.error('[avisos]', e);
    return fail(500, 'SERVER_ERROR', 'Não foi possível ler os avisos.');
  }
}

/** Formulário: campo `report` (JSON) e até 3 campos `photo`. */
export const POST = (req: Request) => withUser(req, async (user) => {
  const form = await req.formData().catch(() => null);
  const raw = form?.get('report');
  let json: unknown = null;
  try { json = typeof raw === 'string' ? JSON.parse(raw) : null; } catch { /* recusado abaixo */ }
  const p = parse(reportSchema, json);
  if (!p.ok) return p.response;
  const files = (form?.getAll('photo') ?? []).filter((f): f is File => typeof f !== 'string');
  if (files.length > MAX_PHOTOS || files.some((f) => f.size > MAX_UPLOAD_BYTES)) return fail(413, 'TOO_LARGE', `Até ${MAX_PHOTOS} fotos por aviso.`);
  if (!p.data.note && !files.length && p.data.kind === 'info') return fail(400, 'BAD_REQUEST', 'Escreva algo ou anexe uma foto.');
  const photos = [];
  for (const f of files) {
    const clean = await cleanPhoto(new Uint8Array(await f.arrayBuffer()));
    if (!clean) return fail(415, 'BAD_PHOTO', 'Uma das fotos não pôde ser lida.');
    photos.push(clean);
  }
  return (await createReport(user.id, p.data, photos)) === 'limit'
    ? fail(429, 'DAILY_LIMIT', `Limite de ${DAILY_LIMIT} avisos por dia.`) : privateJson({ ok: true, id: p.data.id }, 201);
});
