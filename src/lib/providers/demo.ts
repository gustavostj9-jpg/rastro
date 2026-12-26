import type { PointOfInterest, Position, RouteShape, Terrain, Trail, TrailSource, TrailStatus, TrailWarning, Difficulty, PoiKind } from '@/types';
import { distance, elevationGainLoss, estimateDurationMin, geometryLength, inBBox, toLatLon } from '@/lib/geo';
import { diffUpdate, type TrailProvider } from './types';
import { withVersion } from './version';

/**
 * Trilhas FICTÍCIAS para desenvolvimento. O traçado é gerado por fórmula e não corresponde a caminho nenhum.
 * A interface marca todas como fictícias e o Modo Expedição nunca as declara prontas para uso real.
 */
const SOURCE: TrailSource = { id: 'demo', label: 'Demonstração (fictícia)', kind: 'demo' };
const DATE = '2026-12-01T09:00:00.000Z';

interface Spec {
  slug: string; name: string; summary: string; lat: number; lon: number; radiusM: number;
  shape: RouteShape; terrain: Terrain; difficulty: Difficulty; status: TrailStatus;
  baseAlt: number; climb: number; seed: number; warn?: { title: string; detail: string; severity: TrailWarning['severity'] };
}

const SPECS: Spec[] = [
  { slug: 'mirante-ficticio', name: 'Volta do Mirante Fictício', summary: 'Circular curta em floresta, com subida constante até um mirante.',
    lat: 42.547, lon: 2.392, radiusM: 900, shape: 'loop', terrain: 'forest', difficulty: 'moderate', status: 'open', baseAlt: 690, climb: 310, seed: 1 },
  { slug: 'crista-inventada', name: 'Crista Inventada', summary: 'Subida longa e exposta. Só com tempo estável.',
    lat: 42.523, lon: 2.444, radiusM: 4200, shape: 'out_and_back', terrain: 'mountain', difficulty: 'hard', status: 'open', baseAlt: 1550, climb: 980, seed: 2,
    warn: { title: 'Trecho exposto', detail: 'Passagem estreita com queda lateral. Não atravessar com vento forte.', severity: 'caution' } },
  { slug: 'garganta-exemplo', name: 'Garganta de Exemplo', summary: 'Cânion estreito onde o sinal de GPS costuma piorar.',
    lat: 42.459, lon: 2.607, radiusM: 1300, shape: 'one_way', terrain: 'canyon', difficulty: 'moderate', status: 'closed', baseAlt: 380, climb: 180, seed: 3,
    warn: { title: 'Trilha fechada', detail: 'Queda de blocos. Aviso fictício, para testar o fluxo de fechamento.', severity: 'danger' } },
  { slug: 'enseadas-teste', name: 'Enseadas de Teste', summary: 'Caminho costeiro com sobe e desce curto e pouca sombra.',
    lat: 42.515, lon: 3.101, radiusM: 2100, shape: 'out_and_back', terrain: 'coast', difficulty: 'easy', status: 'partially_closed', baseAlt: 15, climb: 95, seed: 4,
    warn: { title: 'Desvio sinalizado', detail: 'Trecho final erodido; siga o desvio. Aviso fictício.', severity: 'caution' } },
  { slug: 'bosque-modelo', name: 'Bosque Modelo', summary: 'Passeio plano e curto, bom para testar o registro.',
    lat: 42.602, lon: 2.421, radiusM: 520, shape: 'loop', terrain: 'forest', difficulty: 'easy', status: 'open', baseAlt: 350, climb: 60, seed: 5 },
];

function rng(seed: number) {
  let s = seed * 2654435761;
  return () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((s >>> 0) % 10000) / 10000; };
}

function makeLine(s: Spec): Position[] {
  const r = rng(s.seed);
  const phases = [r() * 6.28, r() * 6.28, r() * 6.28];
  const n = 120;
  const mLat = 1 / 111_320;
  const mLon = mLat / Math.cos((s.lat * Math.PI) / 180);
  const out: Position[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let x: number, y: number;
    if (s.shape === 'loop') {
      const a = t * 2 * Math.PI;
      const k = s.radiusM * (1 + 0.18 * Math.sin(3 * a + phases[0]!) + 0.09 * Math.sin(5 * a + phases[1]!) + 0.03 * Math.sin(11 * a + phases[2]!));
      x = k * Math.cos(a); y = k * Math.sin(a);
    } else {
      const dir = phases[0]!;
      const side = s.radiusM * (0.12 * Math.sin(t * 5 + phases[1]!) + 0.035 * Math.sin(t * 23 + phases[2]!)) * Math.min(1, t * 8);
      const fwd = t * s.radiusM;
      x = fwd * Math.cos(dir) - side * Math.sin(dir);
      y = fwd * Math.sin(dir) + side * Math.cos(dir);
    }
    const hump = s.shape === 'loop' ? (1 - Math.cos(2 * Math.PI * t)) / 2 : t;
    const alt = s.baseAlt + s.climb * hump + s.climb * 0.03 * Math.sin(t * 17);
    out.push([+(s.lon + x * mLon).toFixed(6), +(s.lat + y * mLat).toFixed(6), Math.round(alt)]);
  }
  if (s.shape === 'loop') out[n] = out[0]!;
  return out;
}

function build(s: Spec): Trail {
  const outward = makeLine(s);
  const line = s.shape === 'out_and_back' ? [...outward, ...outward.slice(0, -1).reverse()] : outward;
  const alts = line.map((p) => p[2] as number);
  const { gain, loss } = elevationGainLoss(alts);
  const distanceM = Math.round(geometryLength([line]));
  let along = 0;
  const profile = line.map((p, i): [number, number] => {
    if (i) along += distance(toLatLon(line[i - 1]!), toLatLon(p));
    return [Math.round(along), p[2] as number];
  });
  const warnings: TrailWarning[] = s.warn
    ? [{ id: `${s.slug}-1`, ...s.warn, source: SOURCE.label, official: false, location: outward[Math.floor(outward.length * 0.6)]!, updatedAt: DATE }]
    : [];
  return withVersion({
    id: `demo:${s.slug}`, source: SOURCE, sourceId: s.slug, officialSourceUrl: null,
    name: s.name, summary: s.summary, region: 'Pyrénées-Orientales', countryCode: 'FR', status: s.status,
    difficulty: s.difficulty, difficultyEstimated: false, shape: s.shape, terrain: s.terrain,
    distanceM, durationMin: estimateDurationMin(distanceM, gain, loss),
    geometry: { type: 'MultiLineString', coordinates: [line] },
    elevation: { gainM: gain, lossM: loss, minM: Math.min(...alts), maxM: Math.max(...alts), profile, source: SOURCE.label },
    start: line[0]!, end: s.shape === 'out_and_back' ? outward[outward.length - 1]! : line[line.length - 1]!,
    warnings, lastUpdated: DATE, lastChecked: DATE,
  });
}

const stamp = (t: Trail): Trail => ({ ...t, lastChecked: new Date().toISOString() });

const POI_PLAN: [PoiKind, string, number, string?][] = [
  ['parking', 'Estacionamento de teste', 0], ['water', 'Fonte de teste', 0.3, 'Potabilidade não confirmada: trate a água.'],
  ['viewpoint', 'Mirante de teste', 0.5], ['shelter', 'Abrigo de teste', 0.75], ['emergency', 'Ponto de encontro com resgate (teste)', 0.05],
];

export class DemoProvider implements TrailProvider {
  readonly source = SOURCE;
  readonly idPrefix = 'demo';
  private readonly trails = SPECS.map(build);

  covers() { return true; }
  async searchNearby(q: { lat: number; lon: number; radiusM: number }) {
    return this.trails.filter((t) => distance(q, toLatLon(t.start)) <= q.radiusM).map(stamp);
  }
  async getTrail(id: string) {
    const t = this.trails.find((x) => x.id === id);
    return t ? stamp(t) : null;
  }
  async getTrailUpdates(id: string, since: string | null) {
    const t = await this.getTrail(id);
    return t && diffUpdate(t, since);
  }
  async getPointsOfInterest(bbox: Parameters<TrailProvider['getPointsOfInterest']>[0]) {
    const out: PointOfInterest[] = [];
    for (const t of this.trails) {
      const line = t.geometry.coordinates[0]!;
      const half = t.shape === 'out_and_back' ? line.length / 2 : line.length - 1;
      POI_PLAN.forEach(([kind, name, at, note], i) => {
        const p = line[Math.floor(at * half)]!;
        // Pequeno deslocamento para o ícone não cobrir a linha.
        const position: Position = [p[0] + 0.0004, p[1] + 0.0003];
        if (inBBox(toLatLon(position), bbox))
          out.push({ id: `${t.id}:poi:${i}`, kind, name, ...(note ? { note } : {}), position, source: SOURCE, lastChecked: new Date().toISOString() });
      });
    }
    return out;
  }
}
