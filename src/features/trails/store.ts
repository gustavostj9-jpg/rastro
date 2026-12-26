import { create } from 'zustand';
import type { BBox, Difficulty, LatLon, PointOfInterest, ProviderReport, RouteShape, Terrain, Trail, TrailTaste } from '@/types';
import { api } from '@/lib/api/client';
import { bboxOf, distance, inBBox, padBBox, toLatLon } from '@/lib/geo';
import { DEFAULT_CENTER } from '@/lib/maps/defaults';
import { savedPois, savedTrail, savedTrails } from '@/lib/offline/regions';

export interface Filters {
  /** Limites superiores. null = qualquer. */
  maxDistanceKm: number | null;
  maxDurationH: number | null;
  maxGainM: number | null;
  difficulty: Difficulty[];
  terrain: Terrain[];
  shape: RouteShape[];
  officialOnly: boolean;
}
export const NO_FILTERS: Filters = { maxDistanceKm: null, maxDurationH: null, maxGainM: null, difficulty: [], terrain: [], shape: [], officialOnly: false };

interface TrailsState {
  center: LatLon;
  /** A busca partiu da posição da pessoa? */
  fromGps: boolean;
  trails: Trail[];
  sources: ProviderReport[];
  loading: boolean;
  error: string | null;
  /** Resultado veio só do que está salvo no aparelho. */
  savedOnly: boolean;
  filters: Filters;
  details: Record<string, Trail>;
  missing: string | null;
  pois: PointOfInterest[];
}
export const useTrails = create<TrailsState>()(() => ({
  center: DEFAULT_CENTER, fromGps: false, trails: [], sources: [], loading: false, error: null, savedOnly: false,
  filters: NO_FILTERS, details: {}, missing: null, pois: [],
}));

export const activeFilters = (f: Filters) =>
  [f.maxDistanceKm, f.maxDurationH, f.maxGainM].filter((v) => v != null).length + [f.difficulty, f.terrain, f.shape].filter((v) => v.length).length + Number(f.officialOnly);

/** A trilha combina com o que a pessoa disse gostar? null = ela não disse nada. */
export function matchesTaste(t: Trail, taste: TrailTaste): boolean | null {
  if (!taste.difficulty.length && !taste.shape.length && taste.maxDistanceKm == null && taste.maxGainM == null) return null;
  return (!taste.difficulty.length || taste.difficulty.includes(t.difficulty)) && (!taste.shape.length || taste.shape.includes(t.shape))
    && (taste.maxDistanceKm == null || t.distanceM <= taste.maxDistanceKm * 1000)
    // Sem desnível informado não dá para dizer que combina com quem quer pouca subida.
    && (taste.maxGainM == null || (t.elevation.gainM != null && t.elevation.gainM <= taste.maxGainM));
}

export function applyFilters(trails: Trail[], f: Filters): { shown: Trail[]; unknownGain: number } {
  let unknownGain = 0;
  const shown = trails.filter((t) => {
    if (f.officialOnly && t.source.kind !== 'official') return false;
    if (f.maxDistanceKm != null && t.distanceM > f.maxDistanceKm * 1000) return false;
    if (f.maxDurationH != null && t.durationMin > f.maxDurationH * 60) return false;
    if (f.difficulty.length && !f.difficulty.includes(t.difficulty)) return false;
    if (f.terrain.length && !f.terrain.includes(t.terrain)) return false;
    if (f.shape.length && !f.shape.includes(t.shape)) return false;
    if (f.maxGainM != null) {
      // Desnível desconhecido não passa por “pouco desnível”; a tela conta quantas ficaram de fora.
      if (t.elevation.gainM == null) { unknownGain++; return false; }
      if (t.elevation.gainM > f.maxGainM) return false;
    }
    return true;
  });
  return { shown, unknownGain };
}

export const SEARCH_RADIUS_M = 15_000;
let current: AbortController | null = null;

export async function searchTrails(center: LatLon, fromGps: boolean) {
  current?.abort();
  const ctl = (current = new AbortController());
  const sortNear = (list: Trail[]) => [...list].sort((a, b) => distance(center, toLatLon(a.start)) - distance(center, toLatLon(b.start)));
  useTrails.setState({ center, fromGps, loading: true, error: null });
  const saved = await savedTrails().catch(() => [] as Trail[]);
  if (ctl.signal.aborted) return;
  const savedNear = saved.filter((t) => distance(center, toLatLon(t.start)) <= SEARCH_RADIUS_M * 2);
  // O que está no aparelho aparece na hora; a rede só acrescenta.
  if (savedNear.length) useTrails.setState({ trails: sortNear(savedNear), savedOnly: true });
  try {
    const r = await api.nearby(center.lat, center.lon, SEARCH_RADIUS_M, ctl.signal);
    if (ctl.signal.aborted) return;
    const ids = new Set(r.trails.map((t) => t.id));
    useTrails.setState({ trails: sortNear([...r.trails, ...savedNear.filter((t) => !ids.has(t.id))]), sources: r.sources, savedOnly: false, loading: false });
  } catch {
    if (ctl.signal.aborted) return;
    useTrails.setState({
      loading: false, savedOnly: true, sources: [], trails: sortNear(saved),
      error: navigator.onLine ? 'Não foi possível buscar trilhas agora.' : null,
    });
  }
}

/** Salva → memória → rede. A versão com desnível vem do detalhe, não da lista. */
export async function loadTrail(id: string): Promise<Trail | null> {
  const known = useTrails.getState().details[id];
  if (known) return known;
  const put = (t: Trail) => useTrails.setState((s) => ({ details: { ...s.details, [id]: t }, missing: null }));
  const local = await savedTrail(id).catch(() => null);
  if (local) { put(local); return local; }
  const listed = useTrails.getState().trails.find((t) => t.id === id) ?? null;
  if (listed) put(listed);
  try {
    const t = await api.trail(id);
    put(t);
    return t;
  } catch {
    if (!listed) useTrails.setState({ missing: id });
    return listed;
  }
}
export const setDetail = (t: Trail) => useTrails.setState((s) => ({ details: { ...s.details, [t.id]: t } }));
export const trailBBox = (t: Trail): BBox => padBBox(bboxOf(t.geometry.coordinates.flat().map(toLatLon)), 1000);

export async function loadPois(bbox: BBox) {
  const local = (await savedPois().catch(() => [])).filter((p) => inBBox(toLatLon(p.position), bbox));
  const merge = (add: PointOfInterest[]) => useTrails.setState((s) => {
    const m = new Map([...s.pois, ...add].map((p) => [p.id, p]));
    return { pois: [...m.values()].slice(-1500) };
  });
  if (local.length) merge(local);
  if (!navigator.onLine || bbox[2] - bbox[0] > 0.7 || bbox[3] - bbox[1] > 0.7) return;
  try { merge((await api.pois(bbox)).pois); } catch { /* pontos de interesse são extra: sem eles o mapa segue */ }
}
