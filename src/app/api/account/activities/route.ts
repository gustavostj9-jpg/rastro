import { privateJson, withUser } from '@/lib/api/user';
import { query } from '@/lib/server/db';

/** Caminhadas e pontos marcados da conta, para restaurar em outro aparelho. */
export const GET = (req: Request) => withUser(req, async (u) => {
  const [activities, markers] = await Promise.all([
    query<{ data: unknown }>('select data from activity where user_id = $1 order by started_at desc limit 2000', [u.id]),
    query<{ data: unknown }>('select data from user_marker where user_id = $1 limit 5000', [u.id]),
  ]);
  return privateJson({ activities: activities.map((r) => r.data), markers: markers.map((r) => r.data) });
});
