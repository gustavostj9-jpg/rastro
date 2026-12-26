import type { BBox, Difficulty, PointOfInterest, PoiKind, Position, RouteShape, Terrain, Trail, TrailSource } from '@/types';
import { distance, estimateDurationMin, geometryLength, toLatLon } from '@/lib/geo';
import { analyzeNetwork } from '@/lib/geo/network';
import { diffUpdate, type NearbyQuery, type TrailProvider } from './types';
import { nameTrails } from './naming';
import { withVersion } from './version';

const SOURCE: TrailSource = { id: 'osm', label: 'OpenStreetMap', kind: 'community', licence: 'ODbL 1.0' };

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  timestamp?: string;
  tags?: Record<string, string>;
  members?: { type: string; ref: number; role: string; geometry?: ({ lat: number; lon: number } | null)[] }[];
}

const SKIP_ROLES = /^(alternat|excursion|approach|connection|link|shortcut|detour)/i;
const JOIN_M = 15;
/** Travessias de vários dias (GR) não cabem numa lista de “trilhas próximas”. */
const MAX_LENGTH_M = 60_000;

const near = (a: Position, b: Position) => distance(toLatLon(a), toLatLon(b)) <= JOIN_M;

/**
 * Une os trechos de uma relação. O OSM não garante ordem nem sentido, então cada trecho é encaixado
 * na ponta mais próxima. O que não encosta em nada vira linha separada — nunca inventamos ligação.
 */
export function stitch(ways: Position[][]): Position[][] {
  const pool = ways.filter((w) => w.length > 1).map((w) => [...w]);
  const lines: Position[][] = [];
  while (pool.length) {
    let line = pool.shift()!;
    for (let grew = true; grew && pool.length; ) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i]!;
        const head = line[0]!, tail = line[line.length - 1]!;
        const a = w[0]!, b = w[w.length - 1]!;
        if (near(tail, a)) line = [...line, ...w.slice(1)];
        else if (near(tail, b)) line = [...line, ...w.reverse().slice(1)];
        else if (near(head, b)) line = [...w.slice(0, -1), ...line];
        else if (near(head, a)) line = [...w.reverse().slice(0, -1), ...line];
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    lines.push(line);
  }
  return lines;
}

const SAC: Record<string, Difficulty> = {
  strolling: 'easy', hiking: 'easy', mountain_hiking: 'moderate', demanding_mountain_hiking: 'hard',
  alpine_hiking: 'expert', demanding_alpine_hiking: 'expert', difficult_alpine_hiking: 'expert',
};
const estimateDifficulty = (m: number): Difficulty => (m < 6000 ? 'easy' : m < 14_000 ? 'moderate' : 'hard');

export function normalizeRelation(el: OverpassElement, checkedAt = new Date().toISOString()): Trail | null {
  if (el.type !== 'relation' || !el.members) return null;
  const tags = el.tags ?? {};
  const ways = el.members
    .filter((m) => m.type === 'way' && m.geometry && !SKIP_ROLES.test(m.role))
    .map((m) => m.geometry!.filter((g) => g != null).map((g): Position => [g.lon, g.lat]));
  const stitched = stitch(ways);
  if (!stitched.length) return null;
  if (geometryLength(stitched) > MAX_LENGTH_M) return null;
  const net = analyzeNetwork(stitched);
  const branched = stitched.length > 1 && net.components === 1 && net.lines.length > 1;
  // Com percurso contínuo, distância, desnível e avanço passam a valer para a caminhada inteira.
  const lines = net.tour ? [net.tour] : stitched;
  const distanceM = Math.round(geometryLength(lines));
  if (distanceM < 300) return null;

  const start = lines[0]![0]!;
  const lastLine = lines[lines.length - 1]!;
  const end = lastLine[lastLine.length - 1]!;
  const closed = distance(toLatLon(start), toLatLon(end)) < 150;
  const shape: RouteShape = branched ? 'branched' : tags.roundtrip === 'yes' || closed ? 'loop' : 'one_way';
  const sac = tags.sac_scale ? SAC[tags.sac_scale] : undefined;
  const officialUrl = tags.website ?? tags.url ?? null;
  const terrain: Terrain = 'mixed';

  return withVersion({
    id: `osm:relation:${el.id}`, source: SOURCE, sourceId: `relation/${el.id}`,
    officialSourceUrl: officialUrl && /^https?:\/\//.test(officialUrl) ? officialUrl : null,
    name: tags.name ?? tags.ref ?? `Trilha sem nome (OSM ${el.id})`,
    ...(tags.name ?? tags.ref ? {} : { unnamed: true }),
    summary: tags.description ?? (tags.operator ? `Mantida por ${tags.operator}` : ''),
    region: tags.from && tags.to ? `${tags.from} → ${tags.to}` : '', countryCode: '',
    // O OSM não informa abertura de forma confiável. Dizer “aberta” seria inventar.
    status: 'unknown',
    difficulty: sac ?? estimateDifficulty(distanceM), difficultyEstimated: !sac,
    shape, terrain, distanceM, durationMin: estimateDurationMin(distanceM, null, null),
    geometry: { type: 'MultiLineString', coordinates: lines },
    elevation: { gainM: null, lossM: null, minM: null, maxM: null, profile: [], source: null },
    start, end,
    warnings: branched
      ? [{ id: `osm-${el.id}-branches`, severity: 'info', title: 'Trilha com ramificações',
           detail: net.tour
             ? 'Distância, subida e tempo são para percorrer todos os trechos e voltar ao início. Você pode fazer só uma parte.'
             : 'A distância soma os trechos uma vez cada. A caminhada real pode ser maior, por repetir trechos.',
           source: SOURCE.label, official: false, updatedAt: checkedAt.slice(0, 10) }]
      : net.components > 1
      ? [{ id: `osm-${el.id}-gaps`, severity: 'caution', title: 'Traçado com interrupções',
           detail: `A fonte tem ${net.components} partes que não se conectam. Confira num mapa oficial.`,
           source: SOURCE.label, official: false, updatedAt: checkedAt.slice(0, 10) }]
      : [],
    lastUpdated: el.timestamp ?? null, lastChecked: checkedAt,
  });
}

const POI_RULES: [PoiKind, (t: Record<string, string>) => boolean, string][] = [
  ['emergency', (t) => t.emergency === 'phone' || t.highway === 'emergency_access_point' || t.emergency === 'mountain_rescue', 'Ponto de emergência'],
  ['refuge', (t) => t.tourism === 'alpine_hut' || t.tourism === 'wilderness_hut', 'Refúgio'],
  ['shelter', (t) => t.amenity === 'shelter', 'Abrigo'],
  ['water', (t) => t.amenity === 'drinking_water' || t.natural === 'spring', 'Água'],
  ['parking', (t) => t.amenity === 'parking', 'Estacionamento'],
  ['viewpoint', (t) => t.tourism === 'viewpoint', 'Mirante'],
  ['danger', (t) => !!t.hazard, 'Perigo'],
];

export function normalizePoi(el: OverpassElement, checkedAt = new Date().toISOString()): PointOfInterest | null {
  const t = el.tags ?? {};
  const at = el.center ?? (el.lat != null && el.lon != null ? { lat: el.lat, lon: el.lon } : null);
  const rule = POI_RULES.find(([, test]) => test(t));
  if (!at || !rule) return null;
  let note: string | undefined;
  if (rule[0] === 'water') {
    const safe = t.drinking_water === 'yes' || (t.amenity === 'drinking_water' && t.drinking_water !== 'no');
    note = safe ? 'Marcada como potável no OpenStreetMap. Pode estar seca.' : 'Potabilidade não confirmada: trate a água.';
  }
  if (rule[0] === 'danger') note = t.hazard;
  return {
    id: `osm:${el.type}:${el.id}`, kind: rule[0], name: t.name ?? rule[2], ...(note ? { note } : {}),
    position: [at.lon, at.lat], source: SOURCE, lastChecked: checkedAt,
  };
}

export class OsmProvider implements TrailProvider {
  readonly source = SOURCE;
  readonly idPrefix = 'osm';
  constructor(private readonly endpoints: string[], private readonly userAgent: string) {}

  covers() { return true; }

  private async query(ql: string, signal: AbortSignal, revalidate: number): Promise<OverpassElement[]> {
    let last: unknown = new Error('Nenhum servidor Overpass configurado');
    for (const url of this.endpoints) {
      try {
        const res = await fetch(`${url}?data=${encodeURIComponent(ql)}`, {
          headers: { 'User-Agent': this.userAgent, Accept: 'application/json' },
          // Divide o prazo: um servidor travado não consome o tempo do próximo.
          signal: AbortSignal.any([signal, AbortSignal.timeout(11_000)]),
          next: { revalidate },
        });
        if (!res.ok) throw new Error(`Overpass respondeu ${res.status}`);
        const body = (await res.json()) as { elements?: OverpassElement[]; remark?: string };
        // O Overpass devolve 200 com lista vazia quando estoura o tempo; isso é falha, não “zero trilhas”.
        if (body.remark && /error|timed out/i.test(body.remark)) throw new Error('Overpass excedeu o tempo');
        return body.elements ?? [];
      } catch (e) {
        if (signal.aborted) throw e;
        last = e;
      }
    }
    throw last;
  }

  async searchNearby(q: NearbyQuery, signal: AbortSignal) {
    // ~1 km de precisão: compartilha cache entre usuários e não envia a posição exata a terceiros.
    const at = `${Math.round(Math.min(q.radiusM, 25_000))},${q.lat.toFixed(2)},${q.lon.toFixed(2)}`;
    const route = '["type"="route"]["route"~"^(hiking|foot)$"]';
    const els = await this.query(
      `[out:json][timeout:10];(relation${route}["network"="lwn"](around:${at});relation${route}[!"network"](around:${at}););out meta geom 40;`,
      signal, 6 * 3600);
    return nameTrails(els.map((e) => normalizeRelation(e)).filter((t) => t !== null));
  }

  async getTrail(id: string, signal: AbortSignal) {
    const n = /^osm:relation:(\d{1,12})$/.exec(id)?.[1];
    if (!n) return null;
    const [el] = await this.query(`[out:json][timeout:10];relation(${n});out meta geom;`, signal, 3600);
    const trail = el ? normalizeRelation(el) : null;
    return trail && (await nameTrails([trail]))[0]!;
  }

  async getTrailUpdates(id: string, since: string | null, signal: AbortSignal) {
    const t = await this.getTrail(id, signal);
    return t && diffUpdate(t, since);
  }

  async getPointsOfInterest([w, s, e, n]: BBox, signal: AbortSignal) {
    const box = [s, w, n, e].map((v) => v.toFixed(3)).join(',');
    const els = await this.query(
      `[out:json][timeout:10][bbox:${box}];(nwr["amenity"~"^(drinking_water|parking|shelter)$"];node["natural"="spring"];nwr["tourism"~"^(alpine_hut|wilderness_hut|viewpoint)$"];node["highway"="emergency_access_point"];node["emergency"~"^(phone|mountain_rescue)$"];node["hazard"];);out center 400;`,
      signal, 24 * 3600);
    return els.map((x) => normalizePoi(x)).filter((p) => p !== null);
  }
}
