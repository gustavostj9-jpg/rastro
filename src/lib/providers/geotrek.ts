import type { BBox, Difficulty, Position, RouteShape, Trail, TrailSource, TrailWarning } from '@/types';
import { distance, inBBox, padBBox, simplifyLine, toLatLon } from '@/lib/geo';
import { diffUpdate, type NearbyQuery, type TrailProvider } from './types';
import { withVersion } from './version';

/**
 * Geotrek é o sistema aberto que parques e departamentos franceses usam para publicar trilhas.
 * Uma instância nova = uma configuração nova; o código é o mesmo.
 * Usamos só dados de fato (nome, traçado, medidas) e o link; textos e fotos ficam no site oficial.
 */
export interface GeotrekConfig {
  source: TrailSource;
  idPrefix: string;
  api: string;
  /** Página pública da trilha. */
  page(id: number): string;
  area: BBox;
  /** Ids da categoria “a pé” nesta instância. */
  practices: number[];
  difficulty: Record<number, Difficulty>;
  route: Record<number, RouteShape>;
  /** Etiqueta “risco de incêndio”, se houver. */
  fireLabel?: number;
  fireInfoUrl?: string;
}

export interface GeotrekTrek {
  id: number;
  name: string;
  difficulty: number | null;
  /** horas */
  duration: number | null;
  length_2d: number | null;
  ascent: number | null;
  descent: number | null;
  min_elevation: number | null;
  max_elevation: number | null;
  route: number | null;
  departure?: string;
  labels?: number[];
  update_datetime?: string;
  published?: boolean | Record<string, boolean>;
  geometry: { type: 'LineString' | 'MultiLineString'; coordinates: number[][] | number[][][] } | null;
}

const FIELDS = 'id,name,difficulty,duration,length_2d,ascent,descent,min_elevation,max_elevation,route,departure,labels,update_datetime,published,geometry';
const round = (c: number[]): Position =>
  c.length > 2 ? [+c[0]!.toFixed(6), +c[1]!.toFixed(6), Math.round(c[2]!)] : [+c[0]!.toFixed(6), +c[1]!.toFixed(6)];

function profileOf(lines: Position[][]): [number, number][] {
  if (lines.length !== 1 || lines[0]!.some((p) => p.length < 3)) return [];
  const line = lines[0]!;
  let along = 0;
  const all = line.map((p, i): [number, number] => {
    if (i) along += distance(toLatLon(line[i - 1]!), toLatLon(p));
    return [Math.round(along), p[2] as number];
  });
  const step = Math.max(1, Math.floor(all.length / 150));
  return all.filter((_, i) => i % step === 0 || i === all.length - 1);
}

export function normalizeTrek(t: GeotrekTrek, cfg: GeotrekConfig, checkedAt = new Date().toISOString()): Trail | null {
  if (!t.geometry || t.published === false || !t.name || !t.length_2d) return null;
  const raw = (t.geometry.type === 'LineString' ? [t.geometry.coordinates] : t.geometry.coordinates) as number[][][];
  const lines = raw.filter((l) => l.length > 1).map((l) => simplifyLine(l.map(round)));
  if (!lines.length) return null;
  const start = lines[0]![0]!, last = lines[lines.length - 1]!, end = last[last.length - 1]!;
  const profile = profileOf(lines);
  const warnings: TrailWarning[] = [];
  if (cfg.fireLabel != null && t.labels?.includes(cfg.fireLabel)) {
    warnings.push({
      id: `${cfg.idPrefix}-${t.id}-fire`, severity: 'caution', title: 'Área com risco de incêndio', source: cfg.source.label, official: true,
      detail: 'De 1º de julho a 15 de setembro o acesso pode ser proibido conforme o risco do dia. Consulte antes de ir.',
      ...(cfg.fireInfoUrl ? { url: cfg.fireInfoUrl } : {}), updatedAt: t.update_datetime ?? checkedAt.slice(0, 10),
    });
  }
  return withVersion({
    id: `${cfg.idPrefix}:${t.id}`, source: cfg.source, sourceId: String(t.id), officialSourceUrl: cfg.page(t.id),
    name: t.name.trim(), summary: t.departure ? `Início: ${t.departure}` : '', region: t.departure ?? '', countryCode: 'FR',
    // Estar publicada não garante estar aberta hoje: a API não informa fechamentos temporários.
    status: 'unknown',
    difficulty: cfg.difficulty[t.difficulty ?? -1] ?? 'unknown', difficultyEstimated: false,
    shape: cfg.route[t.route ?? -1] ?? 'one_way', terrain: 'mixed',
    distanceM: Math.round(t.length_2d), durationMin: Math.round((t.duration ?? 0) * 60),
    geometry: { type: 'MultiLineString', coordinates: lines },
    elevation: {
      gainM: t.ascent ?? null, lossM: t.descent != null ? Math.abs(t.descent) : null,
      minM: t.min_elevation ?? null, maxM: t.max_elevation ?? null, profile, source: cfg.source.label,
    },
    start, end, warnings, lastUpdated: t.update_datetime ?? null, lastChecked: checkedAt,
  });
}

export class GeotrekProvider implements TrailProvider {
  readonly source: TrailSource;
  readonly idPrefix: string;
  constructor(private readonly cfg: GeotrekConfig, private readonly userAgent: string) {
    this.source = cfg.source;
    this.idPrefix = cfg.idPrefix;
  }
  covers(lat: number, lon: number) { return inBBox({ lat, lon }, padBBox(this.cfg.area, 15_000)); }

  private async get<T>(path: string, signal: AbortSignal, revalidate: number): Promise<T | null> {
    const res = await fetch(`${this.cfg.api}${path}`, {
      headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]), next: { revalidate },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${this.cfg.source.id} respondeu ${res.status}`);
    return (await res.json()) as T;
  }

  async searchNearby(q: NearbyQuery, signal: AbortSignal) {
    const box = padBBox([+q.lon.toFixed(2), +q.lat.toFixed(2), +q.lon.toFixed(2), +q.lat.toFixed(2)], q.radiusM).map((v) => v.toFixed(3)).join(',');
    const list = await this.get<{ results: GeotrekTrek[] }>(
      `/trek/?language=fr&page_size=100&in_bbox=${box}&practices=${this.cfg.practices.join(',')}&fields=${FIELDS}`, signal, 6 * 3600);
    return (list?.results ?? []).map((t) => normalizeTrek(t, this.cfg)).filter((t) => t !== null)
      .filter((t) => distance(q, toLatLon(t.start)) <= q.radiusM * 1.2);
  }
  async getTrail(id: string, signal: AbortSignal) {
    const n = id.slice(this.idPrefix.length + 1);
    if (!/^\d{1,9}$/.test(n)) return null;
    const t = await this.get<GeotrekTrek>(`/trek/${n}/?language=fr&fields=${FIELDS}`, signal, 3600);
    return t && normalizeTrek(t, this.cfg);
  }
  async getTrailUpdates(id: string, since: string | null, signal: AbortSignal) {
    const t = await this.getTrail(id, signal);
    return t && diffUpdate(t, since);
  }
  async getPointsOfInterest() { return []; }
}

/** Portal oficial do Departamento dos Pyrénées-Orientales. */
export const RANDO66: GeotrekConfig = {
  source: { id: 'rando66', label: 'Rando66, Département des Pyrénées-Orientales', kind: 'official' },
  idPrefix: 'rando66', api: process.env.RANDO66_API || 'https://admin-pyrenees-orientales.fr/api/v2', page: (id) => `https://rando66.fr/trek/${id}`,
  area: [1.72, 42.33, 3.18, 42.92], practices: [4],
  // Escala da fonte: très facile, facile, difficile, très difficile.
  difficulty: { 1: 'easy', 2: 'easy', 3: 'hard', 4: 'expert' },
  route: { 1: 'loop', 2: 'out_and_back', 3: 'one_way', 4: 'one_way' },
  fireLabel: 2, fireInfoUrl: 'https://www.risque-prevention-incendie.fr/66/',
};
