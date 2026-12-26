import type { Activity, BBox, OfflinePackage, OfflineRegion, PointOfInterest, Trail } from '@/types';
import { bboxOf, padBBox, toLatLon } from '@/lib/geo';
import { TILE_SOURCE, tileKey, tileUrl } from '@/lib/maps/tileSource';
import { db } from './db';
import { EST_TILE_BYTES, fitZoom, isImage, OFFLINE_MIN_ZOOM, tilesForBBox, tilesForTrail } from './tiles';

export class RegionInUseError extends Error {
  constructor() { super('Este mapa está em uso pela atividade atual e não pode ser apagado agora.'); }
}
export class RegionTooLargeError extends Error {
  constructor() { super('Região grande demais. Aproxime o mapa e tente de novo.'); }
}

export interface RegionPlan {
  id: string;
  name: string;
  kind: 'trail' | 'area';
  trailIds: string[];
  bbox: BBox;
  tiles: string[];
  maxZoom: number;
  estimatedBytes: number;
}

export function planTrail(trail: Trail): RegionPlan {
  const lines = trail.geometry.coordinates;
  const { tiles, maxZoom } = fitZoom((z) => tilesForTrail(lines, 1000, OFFLINE_MIN_ZOOM, z));
  if (!tiles.length) throw new RegionTooLargeError();
  return {
    id: `trail:${trail.id}`, name: trail.name, kind: 'trail', trailIds: [trail.id],
    bbox: padBBox(bboxOf(lines.flat().map(toLatLon)), 1000),
    tiles, maxZoom, estimatedBytes: tiles.length * EST_TILE_BYTES,
  };
}

export function planArea(id: string, name: string, bbox: BBox): RegionPlan {
  const { tiles, maxZoom } = fitZoom((z) => tilesForBBox(bbox, OFFLINE_MIN_ZOOM, z));
  if (!tiles.length) throw new RegionTooLargeError();
  return { id, name, kind: 'area', trailIds: [], bbox, tiles, maxZoom, estimatedBytes: tiles.length * EST_TILE_BYTES };
}

export function outsideCoverage(bbox: BBox): boolean {
  const c = TILE_SOURCE.coverage;
  return !!c && (bbox[2] < c[0] || bbox[0] > c[2] || bbox[3] < c[1] || bbox[1] > c[3]);
}

export const listRegions = async () =>
  (await (await db()).getAll('regions')).sort((a, b) => b.updatedAt - a.updatedAt);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchTile(zxy: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const [z, x, y] = zxy.split('/').map(Number) as [number, number, number];
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    signal?.throwIfAborted();
    try {
      const res = await fetch(tileUrl(z, x, y), {
        signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(signal ? [signal] : [])]),
        cache: 'no-cache',
      });
      if (res.status === 429) {
        await sleep(Math.min(30, Number(res.headers.get('retry-after')) || 5) * 1000);
        throw new Error('A fonte do mapa pediu para esperar (429)');
      }
      if (!res.ok) throw new Error(`Mapa respondeu ${res.status}`);
      const data = await res.arrayBuffer();
      if (!isImage(data)) throw new Error('Resposta do mapa não é uma imagem');
      return data;
    } catch (e) {
      if (signal?.aborted) throw e;
      lastError = e;
      await sleep(400 * 2 ** attempt);
    }
  }
  throw lastError;
}

export interface DownloadOptions {
  signal?: AbortSignal;
  /** Rebaixa também o que já existe (Atualizar). */
  refresh?: boolean;
  onProgress?: (done: number, total: number, bytes: number) => void;
  /** Injetável nos testes. */
  loadTile?: (zxy: string, signal?: AbortSignal) => Promise<ArrayBuffer>;
}

/**
 * Baixa ou retoma uma região. O que já existe só é substituído depois que o novo chegou inteiro:
 * uma atualização interrompida nunca deixa a pessoa com menos mapa do que tinha.
 */
export async function downloadRegion(
  plan: RegionPlan, pkg: OfflinePackage, opts: DownloadOptions = {},
): Promise<OfflineRegion> {
  const d = await db();
  const load = opts.loadTile ?? fetchTile;
  const previous = await d.get('regions', plan.id);
  const now = Date.now();

  const have = new Set<string>();
  if (!opts.refresh) {
    const keys = new Set(await d.getAllKeys('tiles'));
    for (const t of plan.tiles) if (keys.has(tileKey(t))) have.add(t);
  }

  let region: OfflineRegion = {
    id: plan.id, name: plan.name, kind: plan.kind, trailIds: plan.trailIds, bbox: plan.bbox,
    minZoom: OFFLINE_MIN_ZOOM, maxZoom: plan.maxZoom, tileSourceId: TILE_SOURCE.id, tiles: plan.tiles,
    tilesDone: have.size, bytes: previous?.bytes ?? 0, estimatedBytes: plan.estimatedBytes,
    packageVersion: previous?.packageVersion ?? pkg.version,
    // Ao atualizar uma região pronta, ela segue pronta: os dados antigos continuam todos lá.
    status: opts.refresh && previous?.status === 'ready' ? 'ready' : 'downloading',
    createdAt: previous?.createdAt ?? now, updatedAt: previous?.updatedAt ?? now,
  };
  await savePackage(plan, pkg);
  await d.put('regions', region);

  const queue = plan.tiles.filter((t) => !have.has(t));
  let done = have.size, failed = 0, bytes = 0, streak = 0;
  opts.onProgress?.(done, plan.tiles.length, bytes);

  const worker = async () => {
    for (;;) {
      const t = queue.shift();
      if (!t || opts.signal?.aborted || streak >= 12) return;
      try {
        const data = await load(t, opts.signal);
        await d.put('tiles', { key: tileKey(t), data, savedAt: Date.now() });
        done++; bytes += data.byteLength; streak = 0;
        opts.onProgress?.(done, plan.tiles.length, bytes);
      } catch (e) {
        // Sem espaço: insistir não adianta.
        if (e instanceof DOMException && e.name === 'QuotaExceededError') { queue.length = 0; streak = 99; }
        failed++; streak++;
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));

  const check = await verifyRegion(region);
  const complete = check.missing === 0;
  const refreshed = complete && failed === 0 && !opts.signal?.aborted && queue.length === 0;
  region = {
    ...region, tilesDone: plan.tiles.length - check.missing, bytes: check.bytes,
    status: complete ? 'ready' : 'incomplete',
    packageVersion: refreshed ? pkg.version : region.packageVersion,
    updatedAt: refreshed ? Date.now() : region.updatedAt,
  };
  await d.put('regions', region);
  return region;
}

async function savePackage(plan: RegionPlan, pkg: OfflinePackage) {
  const d = await db();
  const tx = d.transaction(['trails', 'pois'], 'readwrite');
  for (const trail of pkg.trails) void tx.objectStore('trails').put({ id: trail.id, trail, savedAt: Date.now() });
  // Só troca os pontos salvos se a fonte respondeu; falha dela não apaga o que já temos.
  if (pkg.pois.length || pkg.failedSources.length === 0) {
    const store = tx.objectStore('pois');
    for (const k of await store.index('byRegion').getAllKeys(plan.id)) void store.delete(k);
    for (const poi of pkg.pois) void store.put({ id: `${plan.id}|${poi.id}`, regionId: plan.id, poi });
  }
  await tx.done;
}

/** Lê cada quadrado do banco e confere a imagem. Detecta mapa incompleto ou corrompido. */
export async function verifyRegion(region: Pick<OfflineRegion, 'tiles' | 'tileSourceId'>) {
  const d = await db();
  let missing = 0, corrupt = 0, bytes = 0;
  const CHUNK = 200;
  for (let i = 0; i < region.tiles.length; i += CHUNK) {
    const tx = d.transaction('tiles', 'readonly');
    const rows = await Promise.all(region.tiles.slice(i, i + CHUNK).map((t) => tx.store.get(tileKey(t, region.tileSourceId))));
    for (const row of rows) {
      if (!row) missing++;
      else if (!isImage(row.data)) { missing++; corrupt++; }
      else bytes += row.data.byteLength;
    }
  }
  return { missing, corrupt, bytes };
}

/** Verifica e registra o resultado. Quadrados corrompidos são apagados para poderem ser rebaixados. */
export async function auditRegion(id: string): Promise<OfflineRegion | null> {
  const d = await db();
  const region = await d.get('regions', id);
  if (!region) return null;
  const r = await verifyRegion(region);
  if (r.corrupt) {
    for (const t of region.tiles) {
      const row = await d.get('tiles', tileKey(t, region.tileSourceId));
      if (row && !isImage(row.data)) await d.delete('tiles', row.key);
    }
  }
  const next: OfflineRegion = {
    ...region, bytes: r.bytes, tilesDone: region.tiles.length - r.missing,
    status: r.missing === 0 ? 'ready' : 'incomplete',
  };
  await d.put('regions', next);
  return next;
}

/** Regiões que a atividade em andamento precisa: a escolhida e qualquer outra que cubra a trilha. */
export function isRegionInUse(region: OfflineRegion, active: Activity | null): boolean {
  if (!active || active.status === 'finished') return false;
  return active.regionIds.includes(region.id)
    || (active.trailId != null && region.trailIds.includes(active.trailId))
    // Caminhada livre: não sabemos por onde a pessoa vai, então nada é apagado.
    || active.trailId == null;
}

export async function deleteRegion(id: string): Promise<void> {
  const d = await db();
  const region = await d.get('regions', id);
  if (!region) return;
  // Consulta o banco, não a tela: vale também se outra aba estiver gravando.
  const active = (await d.getAll('activities')).find((a) => a.status !== 'finished') ?? null;
  if (isRegionInUse(region, active)) throw new RegionInUseError();

  const others = (await d.getAll('regions')).filter((r) => r.id !== id);
  const keep = new Set(others.flatMap((r) => r.tiles.map((t) => tileKey(t, r.tileSourceId))));
  const keepTrails = new Set(others.flatMap((r) => r.trailIds));

  const tx = d.transaction(['regions', 'tiles', 'pois', 'trails'], 'readwrite');
  void tx.objectStore('regions').delete(id);
  for (const t of region.tiles) {
    const k = tileKey(t, region.tileSourceId);
    if (!keep.has(k)) void tx.objectStore('tiles').delete(k);
  }
  for (const k of await tx.objectStore('pois').index('byRegion').getAllKeys(id)) void tx.objectStore('pois').delete(k);
  for (const t of region.trailIds) if (!keepTrails.has(t)) void tx.objectStore('trails').delete(t);
  await tx.done;
}

export async function savedTrails(): Promise<Trail[]> {
  return (await (await db()).getAll('trails')).map((r) => r.trail);
}
export async function savedTrail(id: string): Promise<Trail | null> {
  return (await (await db()).get('trails', id))?.trail ?? null;
}
export async function savedPois(): Promise<PointOfInterest[]> {
  const seen = new Map<string, PointOfInterest>();
  for (const r of await (await db()).getAll('pois')) seen.set(r.poi.id, r.poi);
  return [...seen.values()];
}
