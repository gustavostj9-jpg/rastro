import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  Activity, ActivityPoint, OfflineRegion, PointOfInterest, Preferences, SyncJob, Trail, UserMarker,
} from '@/types';
import type { DraftReport, TrailReport } from '@/lib/community/types';
import type { TrailWeather } from '@/lib/weather/service';

export interface StoredTile {
  /** `${tileSourceId}/${z}/${x}/${y}` */
  key: string;
  data: ArrayBuffer;
  savedAt: number;
}
export interface StoredTrail {
  id: string;
  trail: Trail;
  savedAt: number;
}
export interface StoredPoi {
  id: string;
  regionId: string;
  poi: PointOfInterest;
}

export interface RastroDB extends DBSchema {
  tiles: { key: string; value: StoredTile };
  regions: { key: string; value: OfflineRegion };
  trails: { key: string; value: StoredTrail };
  pois: { key: string; value: StoredPoi; indexes: { byRegion: string } };
  activities: { key: string; value: Activity; indexes: { byStarted: number } };
  activityPoints: { key: [string, number]; value: ActivityPoint };
  markers: { key: string; value: UserMarker };
  preferences: { key: string; value: Preferences };
  emergency: { key: string; value: { id: string; version: string; savedAt: number; articles: unknown } };
  syncQueue: { key: string; value: SyncJob };
  weather: { key: string; value: TrailWeather };
  /** Avisos e fotos de cada trilha, como vistos da última vez com rede. */
  community: { key: string; value: { trailId: string; reports: TrailReport[]; savedAt: number } };
  /** Avisos escritos sem rede, esperando envio. */
  outbox: { key: string; value: DraftReport };
  meta: { key: string; value: { key: string; value: string | number } };
}

export const DB_NAME = 'rastro';
/**
 * Versão do esquema local. Para mudar: some 1 e acrescente um bloco `if (from < N)`.
 * Nunca edite blocos já publicados e nunca apague dados de atividade numa migração.
 * Só acrescente: enquanto a pessoa não toca em "Atualizar", a versão antiga do app ainda abre este banco.
 */
export const DB_VERSION = 2;

let connection: Promise<IDBPDatabase<RastroDB>> | null = null;

export function db(): Promise<IDBPDatabase<RastroDB>> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Armazenamento local indisponível'));
  const lifecycle = {
    blocking(_cur: number, _next: number | null, event: IDBVersionChangeEvent) {
      (event.target as IDBDatabase | null)?.close();
      connection = null;
    },
    terminated() { connection = null; },
  };
  connection ??= openDB<RastroDB>(DB_NAME, DB_VERSION, {
    ...lifecycle,
    upgrade(d, from) {
      if (from < 1) {
        d.createObjectStore('tiles', { keyPath: 'key' });
        d.createObjectStore('regions', { keyPath: 'id' });
        d.createObjectStore('trails', { keyPath: 'id' });
        d.createObjectStore('pois', { keyPath: 'id' }).createIndex('byRegion', 'regionId');
        d.createObjectStore('activities', { keyPath: 'id' }).createIndex('byStarted', 'startedAt');
        d.createObjectStore('activityPoints', { keyPath: ['activityId', 'seq'] });
        d.createObjectStore('markers', { keyPath: 'id' });
        d.createObjectStore('preferences');
        d.createObjectStore('emergency', { keyPath: 'id' });
        d.createObjectStore('syncQueue', { keyPath: 'id' });
        d.createObjectStore('meta', { keyPath: 'key' });
      }
      if (from < 2) {
        d.createObjectStore('weather', { keyPath: 'id' });
        d.createObjectStore('community', { keyPath: 'trailId' });
        d.createObjectStore('outbox', { keyPath: 'id' });
      }
    },
  }).catch((e: unknown) => {
    // Banco já atualizado por uma versão mais nova do app: abre como está, em vez de parar de gravar.
    if ((e as DOMException | null)?.name === 'VersionError') return openDB<RastroDB>(DB_NAME, undefined, lifecycle);
    throw e;
  }).catch((e: unknown) => { connection = null; throw e; });
  return connection;
}

export async function getMeta(key: string) {
  return (await (await db()).get('meta', key))?.value ?? null;
}
export async function setMeta(key: string, value: string | number) {
  await (await db()).put('meta', { key, value });
}

export interface StorageInfo { usage: number; quota: number; free: number; persisted: boolean }

export async function storageInfo(): Promise<StorageInfo | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  const persisted = (await navigator.storage.persisted?.()) ?? false;
  return { usage, quota, free: Math.max(0, quota - usage), persisted };
}
/** Pede ao navegador para não limpar os mapas sozinho quando faltar espaço. */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
