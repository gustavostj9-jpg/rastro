import 'server-only';
import type { BBox, PointOfInterest, ProviderReport, Trail, TrailSearchResult, TrailUpdate } from '@/types';
import { enrichElevation } from '@/lib/elevation/ign';
import { DemoProvider } from './demo';
import { GeotrekProvider, RANDO66 } from './geotrek';
import { mergeTrails } from './merge';
import { OsmProvider } from './osm';
import { diffUpdate, type NearbyQuery, type TrailProvider } from './types';

const TIMEOUT_MS = 24_000;

/** Para adicionar uma fonte, implemente TrailProvider e inclua aqui. Nada mais muda. */
function createProviders(): TrailProvider[] {
  const list: TrailProvider[] = [];
  if (process.env.ENABLE_RANDO66 !== 'false') list.push(new GeotrekProvider(RANDO66, process.env.APP_USER_AGENT || 'Rastro/0.1'));
  if (process.env.ENABLE_OSM !== 'false') {
    const urls = (process.env.OVERPASS_URLS || 'https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter')
      .split(',').map((u) => u.trim()).filter(Boolean);
    list.push(new OsmProvider(urls, process.env.APP_USER_AGENT || 'Rastro/0.1'));
  }
  // Trilhas inventadas nunca entram num app publicado sem alguém pedir.
  if (process.env.ENABLE_DEMO_TRAILS === 'true' || (process.env.NODE_ENV !== 'production' && process.env.ENABLE_DEMO_TRAILS !== 'false')) list.push(new DemoProvider());
  return list;
}

let cached: TrailProvider[] | null = null;
export const providers = () => (cached ??= createProviders());
const providerFor = (id: string) => providers().find((p) => id.startsWith(`${p.idPrefix}:`));
const deadline = () => AbortSignal.timeout(TIMEOUT_MS);

/** Consulta todas em paralelo. Uma fonte fora do ar vira aviso no relatório, nunca erro da busca. */
async function fanOut<T>(list: TrailProvider[], run: (p: TrailProvider, s: AbortSignal) => Promise<T[]>) {
  const signal = deadline();
  const settled = await Promise.allSettled(list.map((p) => run(p, signal)));
  const items: T[] = [];
  const reports = settled.map((r, i): ProviderReport => {
    const { id, label, kind } = list[i]!.source;
    if (r.status === 'fulfilled') { items.push(...r.value); return { id, label, kind, ok: true, count: r.value.length }; }
    console.error(`[provider:${id}]`, r.reason);
    return { id, label, kind, ok: false, count: 0, error: 'Fonte indisponível no momento' };
  });
  return { items, reports };
}

export async function searchNearby(q: NearbyQuery): Promise<TrailSearchResult> {
  const { items, reports } = await fanOut<Trail>(providers().filter((p) => p.covers(q.lat, q.lon)), (p, s) => p.searchNearby(q, s));
  return { trails: mergeTrails(items), sources: reports, generatedAt: new Date().toISOString() };
}

export async function getTrail(id: string): Promise<Trail | null> {
  const p = providerFor(id);
  if (!p) return null;
  const signal = deadline();
  const trail = await p.getTrail(id, signal);
  return trail && enrichElevation(trail, signal);
}

export async function getTrailUpdates(id: string, since: string | null): Promise<TrailUpdate | null> {
  const p = providerFor(id);
  if (!p) return null;
  const update = await p.getTrailUpdates(id, since, deadline());
  if (!update?.trail) return update;
  // A versão que o aparelho guarda inclui o desnível; compara com a mesma régua.
  return diffUpdate(await enrichElevation(update.trail, deadline()), since);
}

export async function getPois(bbox: BBox): Promise<{ pois: PointOfInterest[]; sources: ProviderReport[] }> {
  const c = { lat: (bbox[1] + bbox[3]) / 2, lon: (bbox[0] + bbox[2]) / 2 };
  const { items, reports } = await fanOut<PointOfInterest>(providers().filter((p) => p.covers(c.lat, c.lon)), (p, s) => p.getPointsOfInterest(bbox, s));
  return { pois: items, sources: reports };
}
