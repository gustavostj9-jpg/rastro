import { z } from 'zod';
import { fail, parse } from '@/lib/api/http';
import { jsonBody, privateJson, withUser } from '@/lib/api/user';
import { isAdmin } from '@/lib/server/auth';
import { removeReport, voteReport } from '@/lib/server/reports';

const idSchema = z.uuid('Aviso inválido');

/** { vote: "confirm" } = ainda está assim. { vote: "flag" } = denunciar. */
export const POST = (req: Request, ctx: RouteContext<'/api/reports/[id]'>) => withUser(req, async (u) => {
  const id = parse(idSchema, (await ctx.params).id);
  if (!id.ok) return id.response;
  const p = parse(z.object({ vote: z.enum(['confirm', 'flag']) }), await jsonBody(req));
  if (!p.ok) return p.response;
  await voteReport(u.id, id.data, p.data.vote);
  return privateJson({ ok: true });
});
export const DELETE = (req: Request, ctx: RouteContext<'/api/reports/[id]'>) => withUser(req, async (u) => {
  const id = parse(idSchema, (await ctx.params).id);
  if (!id.ok) return id.response;
  return (await removeReport(u.id, id.data, isAdmin(u))) ? privateJson({ ok: true }) : fail(404, 'NOT_FOUND', 'Aviso não encontrado');
});
