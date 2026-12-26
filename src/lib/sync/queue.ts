import type { SyncJob } from '@/types';
import { db } from '@/lib/offline/db';

export async function enqueue(kind: SyncJob['kind'], refId: string) {
  const now = Date.now();
  await (await db()).put('syncQueue', { id: `${kind}:${refId}`, kind, refId, attempts: 0, nextAttemptAt: now, lastError: null, createdAt: now });
}
export const pendingJobs = async () => (await db()).getAll('syncQueue');

/** 1, 2, 4… minutos, até 6 horas. */
export const backoffMs = (attempts: number) => Math.min(6 * 3600_000, 60_000 * 2 ** Math.min(attempts, 10));
