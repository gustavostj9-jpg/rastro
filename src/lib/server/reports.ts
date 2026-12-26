import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { MAX_NOTE, REPORT_DAYS, REPORT_KINDS, type ReportKind, type TrailReport } from '@/lib/community/types';
import { pool, query } from './db';

export const TRAIL_ID = /^(osm:relation:\d{1,12}|rando66:\d{1,9}|demo:[a-z-]{1,40})$/;
export const DAILY_LIMIT = 10;
/** Denúncias de pessoas diferentes que escondem um aviso até alguém revisar. */
const FLAGS_TO_HIDE = 3;

export const reportSchema = z.object({
  id: z.uuid(), trailId: z.string().regex(TRAIL_ID, 'Trilha inválida'), kind: z.enum(REPORT_KINDS), note: z.string().trim().max(MAX_NOTE),
  lat: z.number().min(-90).max(90).nullable(), lon: z.number().min(-180).max(180).nullable(), createdAt: z.number().int(),
}).refine((r) => (r.lat == null) === (r.lon == null), 'Posição incompleta');
export type NewReport = z.infer<typeof reportSchema>;

/** “Gustavo S.”: o suficiente para reconhecer, sem publicar o nome inteiro. */
export function publicName(name: string): string {
  const [first = '', ...rest] = name.trim().split(/\s+/);
  const last = rest[rest.length - 1];
  return (first.slice(0, 20) || 'Alguém') + (last ? ` ${last[0]!.toUpperCase()}.` : '');
}

interface Row { id: string; trail_id: string; kind: ReportKind; note: string; lat: number | null; lon: number | null; user_id: string; name: string; created_at: Date; expires_at: Date; photos: string[] | null; confirmations: number; confirmed: boolean }

export async function listReports(trailId: string, viewer: string | null): Promise<TrailReport[]> {
  const rows = await query<Row>(
    `select r.*, u."name",
       (select array_agg(p.id order by p.position) from report_photo p where p.report_id = r.id) as photos,
       (select count(*)::int from report_vote v where v.report_id = r.id and v.vote = 'confirm') as confirmations,
       exists (select 1 from report_vote v where v.report_id = r.id and v.vote = 'confirm' and v.user_id = $2) as confirmed
     from trail_report r join "user" u on u.id = r.user_id
     where r.trail_id = $1 and not r.hidden and r.expires_at > now() order by r.created_at desc limit 60`, [trailId, viewer]);
  return rows.map((r) => ({
    id: r.id, trailId: r.trail_id, kind: r.kind, note: r.note, lat: r.lat, lon: r.lon, author: publicName(r.name), mine: r.user_id === viewer,
    photos: r.photos ?? [], confirmations: r.confirmations, confirmedByMe: r.confirmed, createdAt: r.created_at.toISOString(), expiresAt: r.expires_at.toISOString(),
  }));
}

export type CreateResult = 'ok' | 'limit';
export async function createReport(userId: string, r: NewReport, photos: Buffer[]): Promise<CreateResult> {
  const c = await pool().connect();
  try {
    await c.query('begin');
    // Uma pessoa por vez: dois envios simultâneos não furam o limite do dia.
    await c.query('select pg_advisory_xact_lock(hashtext($1))', [userId]);
    const seen = await c.query('select 1 from trail_report where id = $1', [r.id]);
    if (seen.rowCount) { await c.query('rollback'); return 'ok'; } // reenvio depois de falha de rede
    const { rows } = await c.query(`select count(*)::int as n from trail_report where user_id = $1 and created_at > now() - interval '1 day'`, [userId]);
    if (rows[0].n >= DAILY_LIMIT) { await c.query('rollback'); return 'limit'; }
    // Aviso escrito sem rede conta a partir de quando foi visto, não de quando chegou.
    const seenAt = Math.min(Date.now(), Math.max(r.createdAt, Date.now() - 30 * 86_400_000));
    await c.query(
      `insert into trail_report (id, user_id, trail_id, kind, note, lat, lon, created_at, expires_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [r.id, userId, r.trailId, r.kind, r.note, r.lat, r.lon, new Date(seenAt), new Date(seenAt + REPORT_DAYS[r.kind] * 86_400_000)]);
    for (const [i, jpeg] of photos.entries()) await c.query('insert into report_photo (id, report_id, position, jpeg) values ($1,$2,$3,$4)', [randomUUID(), r.id, i, jpeg]);
    await c.query('commit');
    return 'ok';
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}

export async function voteReport(userId: string, id: string, vote: 'confirm' | 'flag'): Promise<void> {
  // Ninguém confirma nem denuncia o próprio aviso.
  await query(`insert into report_vote (report_id, user_id, vote) select id, $2, $3 from trail_report where id = $1 and user_id <> $2 on conflict do nothing`, [id, userId, vote]);
  if (vote === 'flag') await query(`update trail_report set hidden = true where id = $1 and (select count(*) from report_vote where report_id = $1 and vote = 'flag') >= $2`, [id, FLAGS_TO_HIDE]);
}
export const removeReport = async (userId: string, id: string, admin: boolean) =>
  (await query('delete from trail_report where id = $1 and (user_id = $2 or $3) returning id', [id, userId, admin])).length > 0;
