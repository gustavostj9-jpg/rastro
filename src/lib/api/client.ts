import type { BBox, OfflinePackage, PointOfInterest, ProviderReport, Trail, TrailSearchResult, TrailUpdate } from '@/types';
import type { SyncPayload } from '@/lib/sync/schema';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 30_000, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { ...init, signal: AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])]) });
  const body = (await res.json().catch(() => null)) as (T & { error?: { code: string; message: string } }) | null;
  if (!res.ok || !body) throw new ApiError(res.status, body?.error?.code ?? 'HTTP', body?.error?.message ?? `Erro ${res.status}`);
  return body;
}
const trailPath = (id: string) => `/api/trails/${encodeURIComponent(id)}`;

export const api = {
  /** Envia a posição arredondada (~100 m): basta para buscar e não expõe o ponto exato. */
  nearby: (lat: number, lon: number, radius: number, signal?: AbortSignal) =>
    request<TrailSearchResult>(`/api/trails/nearby?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}&radius=${radius}`, {}, 30_000, signal),
  trail: (id: string) => request<{ trail: Trail }>(trailPath(id)).then((r) => r.trail),
  trailUpdates: (id: string, since: string) => request<TrailUpdate>(`${trailPath(id)}/updates?since=${encodeURIComponent(since)}`),
  pois: (b: BBox) => request<{ pois: PointOfInterest[]; sources: ProviderReport[] }>(`/api/pois?bbox=${b.map((v) => v.toFixed(4)).join(',')}`),
  offlinePackage: (target: { trailId: string } | { bbox: BBox }) =>
    request<OfflinePackage>(`/api/offline/package?${'trailId' in target ? `trailId=${encodeURIComponent(target.trailId)}` : `bbox=${target.bbox.map((v) => v.toFixed(4)).join(',')}`}`, {}, 50_000),
  sync: (payload: SyncPayload) =>
    request<{ ok: true }>('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
};
