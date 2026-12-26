import 'server-only';
import type { ActivityUpload, SyncPayload } from './schema';

/**
 * Onde as atividades sincronizadas ficam. Para produção: implemente com seu banco (modelo em db/schema.sql)
 * e ligue uma autenticação em `currentUserId`. Trajetos de GPS revelam onde a pessoa mora e anda;
 * por isso o servidor recusa guardar qualquer coisa enquanto isso não existir.
 */
export interface SyncRepository {
  /** Precisa ser idempotente: o aparelho reenvia lotes depois de falha de rede. */
  saveActivity(userId: string, upload: ActivityUpload): Promise<void>;
  saveMarkers(userId: string, markers: SyncPayload['markers']): Promise<void>;
}

class MemoryRepository implements SyncRepository {
  private readonly activities = new Map<string, ActivityUpload['activity']>();
  private readonly points = new Map<string, ActivityUpload['points'][number]>();
  private readonly markers = new Map<string, SyncPayload['markers'][number]>();
  async saveActivity(userId: string, { activity, points }: ActivityUpload) {
    this.activities.set(`${userId}/${activity.id}`, activity);
    for (const p of points) this.points.set(`${userId}/${p.activityId}/${p.seq}`, p);
  }
  async saveMarkers(userId: string, markers: SyncPayload['markers']) {
    for (const m of markers) this.markers.set(`${userId}/${m.id}`, m);
  }
}

let memory: MemoryRepository | null = null;

export function repository(): SyncRepository | null {
  if (process.env.SYNC_STORAGE === 'memory') return (memory ??= new MemoryRepository());
  return null;
}

export async function currentUserId(_req: Request): Promise<string | null> {
  void _req;
  return process.env.SYNC_STORAGE === 'memory' ? 'dev-user' : null;
}
