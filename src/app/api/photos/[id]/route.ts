import { z } from 'zod';
import { fail } from '@/lib/api/http';
import { hasDatabase, query } from '@/lib/server/db';

export async function GET(_req: Request, ctx: RouteContext<'/api/photos/[id]'>) {
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success || !hasDatabase()) return fail(404, 'NOT_FOUND', 'Foto não encontrada');
  const [row] = await query<{ jpeg: Buffer }>('select p.jpeg from report_photo p join trail_report r on r.id = p.report_id where p.id = $1 and not r.hidden', [id.data]);
  if (!row) return fail(404, 'NOT_FOUND', 'Foto não encontrada');
  // Uma hora na CDN: foto apagada ou denunciada some logo.
  return new Response(new Uint8Array(row.jpeg), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=3600, s-maxage=3600', 'Content-Security-Policy': "default-src 'none'" } });
}
