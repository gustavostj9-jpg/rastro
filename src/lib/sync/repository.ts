import 'server-only';
import { currentUser } from '@/lib/server/auth';
import { hasDatabase, query } from '@/lib/server/db';
import type { ActivityUpload, SyncPayload } from './schema';

export interface SyncRepository {
  /** Precisa ser idempotente: o aparelho reenvia lotes depois de falha de rede. */
  saveActivity(userId: string, upload: ActivityUpload): Promise<void>;
  saveMarkers(userId: string, markers: SyncPayload['markers']): Promise<void>;
}

class PostgresRepository implements SyncRepository {
  async saveActivity(userId: string, { activity, points }: ActivityUpload) {
    await query(
      `insert into activity (user_id, id, data, started_at) values ($1, $2, $3, to_timestamp($4 / 1000.0))
       on conflict (user_id, id) do update set data = excluded.data, synced_at = now()`,
      [userId, activity.id, JSON.stringify(activity), activity.startedAt]);
    if (!points.length) return;
    await query(
      `insert into activity_chunk (user_id, activity_id, first_seq, points) values ($1, $2, $3, $4)
       on conflict (user_id, activity_id, first_seq) do update set points = excluded.points`,
      [userId, activity.id, points[0]!.seq, JSON.stringify(points)]);
  }
  async saveMarkers(userId: string, markers: SyncPayload['markers']) {
    for (const m of markers) {
      await query('insert into user_marker (user_id, id, data) values ($1, $2, $3) on conflict (user_id, id) do update set data = excluded.data', [userId, m.id, JSON.stringify(m)]);
    }
  }
}
export const repository = (): SyncRepository | null => (hasDatabase() ? new PostgresRepository() : null);
export const currentUserId = async (req: Request) => (await currentUser(req))?.id ?? null;
