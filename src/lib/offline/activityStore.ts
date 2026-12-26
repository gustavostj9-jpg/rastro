import type { Activity, ActivityPoint, UserMarker } from '@/types';
import { db } from './db';

const allPoints = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);

/** Resumo e ponto na mesma transação: se o app fechar no meio, os dois continuam coerentes. */
export async function saveProgress(activity: Activity, point: ActivityPoint | null): Promise<void> {
  const tx = (await db()).transaction(['activities', 'activityPoints'], 'readwrite', { durability: 'strict' });
  await Promise.all([
    tx.objectStore('activities').put(activity),
    point ? tx.objectStore('activityPoints').put(point) : Promise.resolve(),
    tx.done,
  ]);
}

export async function getPoints(activityId: string): Promise<ActivityPoint[]> {
  return (await db()).getAll('activityPoints', allPoints(activityId));
}

export async function listActivities(): Promise<Activity[]> {
  return (await (await db()).getAllFromIndex('activities', 'byStarted')).reverse();
}

/** Atividade interrompida (app fechado, bateria, recarregamento), pronta para continuar. */
export async function findUnfinished(): Promise<{ activity: Activity; points: ActivityPoint[] } | null> {
  const activity = (await listActivities()).find((a) => a.status !== 'finished');
  if (!activity) return null;
  const points = await getPoints(activity.id);
  return { activity: { ...activity, pointCount: points.length ? points[points.length - 1]!.seq + 1 : 0 }, points };
}

export async function deleteActivity(id: string): Promise<void> {
  const d = await db();
  const a = await d.get('activities', id);
  if (a && a.status !== 'finished') throw new Error('Finalize a atividade antes de apagar.');
  const tx = d.transaction(['activities', 'activityPoints', 'syncQueue'], 'readwrite');
  await Promise.all([
    tx.objectStore('activities').delete(id),
    tx.objectStore('activityPoints').delete(allPoints(id)),
    tx.objectStore('syncQueue').delete(`activity:${id}`),
    tx.done,
  ]);
}

export const listMarkers = async (): Promise<UserMarker[]> => (await db()).getAll('markers');
export const saveMarker = async (m: UserMarker) => { await (await db()).put('markers', m); };
export const deleteMarker = async (id: string) => {
  const d = await db();
  await d.delete('markers', id);
  await d.delete('syncQueue', `marker:${id}`);
};
