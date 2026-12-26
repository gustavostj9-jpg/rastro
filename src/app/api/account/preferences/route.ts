import { jsonBody, privateJson, withUser } from '@/lib/api/user';
import { parse } from '@/lib/api/http';
import { query } from '@/lib/server/db';
import { preferencesSchema } from '@/lib/sync/preferences-schema';

export const GET = (req: Request) => withUser(req, async (u) => {
  const [row] = await query<{ data: unknown; changed_at: string }>('select data, changed_at from user_preferences where user_id = $1', [u.id]);
  return privateJson({ preferences: row ? { data: row.data, changedAt: Number(row.changed_at) } : null });
});

/** Vale a mudança mais recente entre os aparelhos. */
export const PUT = (req: Request) => withUser(req, async (u) => {
  const p = parse(preferencesSchema, await jsonBody(req));
  if (!p.ok) return p.response;
  await query(
    `insert into user_preferences (user_id, data, changed_at) values ($1, $2, $3)
     on conflict (user_id) do update set data = excluded.data, changed_at = excluded.changed_at where user_preferences.changed_at < excluded.changed_at`,
    [u.id, JSON.stringify(p.data.data), p.data.changedAt]);
  return privateJson({ ok: true });
});
