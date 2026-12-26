import { privateJson, withUser } from '@/lib/api/user';
import { query } from '@/lib/server/db';

export const GET = (req: Request, ctx: RouteContext<'/api/account/activities/[id]'>) => withUser(req, async (u) => {
  const { id } = await ctx.params;
  const rows = await query<{ points: unknown[] }>('select points from activity_chunk where user_id = $1 and activity_id = $2 order by first_seq', [u.id, id]);
  return privateJson({ points: rows.flatMap((r) => r.points) });
});
export const DELETE = (req: Request, ctx: RouteContext<'/api/account/activities/[id]'>) => withUser(req, async (u) => {
  const { id } = await ctx.params;
  await query('delete from activity where user_id = $1 and id = $2', [u.id, id]);
  return privateJson({ ok: true });
});
