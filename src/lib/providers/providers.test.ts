import { describe, expect, it } from 'vitest';
import type { Position, Trail } from '@/types';
import { geometryLength } from '@/lib/geo';
import { DemoProvider } from './demo';
import { normalizeTrek, RANDO66, type GeotrekTrek } from './geotrek';
import { mergeTrails } from './merge';
import { nameTrails } from './naming';
import { normalizePoi, normalizeRelation, OsmProvider, stitch, type OverpassElement } from './osm';
import type { TrailProvider } from './types';
import { buildElevation } from '@/lib/elevation/ign';

const signal = new AbortController().signal;

describe('OpenStreetMap', () => {
  // Trechos reais da relação 8292781 (ODbL), na ordem embaralhada em que o Overpass os devolve.
  const A: Position[] = [[2.526167, 42.5173232], [2.5260508, 42.5176373], [2.5259274, 42.5177796]];
  const B: Position[] = [[2.509063, 42.5188971], [2.5151718, 42.5143277], [2.5188678, 42.5156702], [2.524466, 42.5169927], [2.5259274, 42.5177796]];
  const C: Position[] = [[2.4960039, 42.5294202], [2.4884287, 42.5181966], [2.5089876, 42.5189419], [2.509063, 42.5188971]];

  it('costura trechos fora de ordem e invertidos sem inventar ligação', () => {
    const lines = stitch([A, B, C]);
    expect(lines).toHaveLength(1);
    expect(geometryLength(lines)).toBeCloseTo(geometryLength([A, B, C]), 0);
    expect(stitch([A, C])).toHaveLength(2);
  });
  const rel = (tags: Record<string, string>, ways: Position[][]): OverpassElement => ({
    type: 'relation', id: 8292781, tags, timestamp: '2026-05-01T00:00:00Z',
    members: ways.map((w, i) => ({ type: 'way', ref: i, role: '', geometry: w.map(([lon, lat]) => ({ lat, lon })) })),
  });
  it('normaliza sem afirmar que a trilha está aberta', () => {
    const t = normalizeRelation(rel({ name: 'Teste', sac_scale: 'demanding_mountain_hiking', website: 'javascript:alert(1)' }, [A, B, C]))!;
    expect(t).toMatchObject({ id: 'osm:relation:8292781', status: 'unknown', difficulty: 'hard', difficultyEstimated: false, officialSourceUrl: null });
    expect(t.elevation.gainM).toBeNull();
  });
  it('avisa quando o traçado tem lacunas', () => {
    expect(normalizeRelation(rel({ name: 'x' }, [A, C]))!.warnings[0]!.title).toMatch(/interrupções/);
  });
  it('trilha com bifurcações vira um percurso contínuo, sem falso aviso de interrupção', () => {
    // Sentier Lambert Narach (relação 1741874, ODbL), reduzido: acesso, anel, desvio e um toco de 8 m.
    const J1: Position = [2.7264178, 42.7040917], S: Position = [2.725824, 42.706848], J2: Position = [2.7139932, 42.7206342], J3: Position = [2.7053935, 42.7293226];
    const main: Position[] = [[2.7255803, 42.6992341], J1, S, [2.7204278, 42.7163817], J2, [2.7058171, 42.7219752], J3];
    const spur: Position[] = [[2.715974, 42.709987], [2.72282, 42.7051937], J1];
    const ring: Position[] = [[2.7053, 42.7293], [2.7109163, 42.7310196], [2.7122417, 42.7277849], J2]; // ponta a ~8 m de J3
    const t = normalizeRelation(rel({ name: 'Narach' }, [main, [[2.7258291, 42.7069171], S], spur, ring]))!;
    expect(t.shape).toBe('branched');
    expect(t.warnings.map((w) => w.severity)).toEqual(['info']);
    expect(t.geometry.coordinates).toHaveLength(1);
    expect(t.start).toEqual(t.end);
    const once = geometryLength([main, spur, ring]);
    const twice = geometryLength([main.slice(0, 5), spur]); // acesso e desvio: ida e volta
    expect(Math.abs(t.distanceM - once - twice)).toBeLessThan(40);
  });
  it('caminhos paralelos que não fecham em ponto único também viram percurso', () => {
    // Dois caminhos entre X e Y mais um terceiro: três saídas em cada cruzamento.
    const at = (x: number, y: number): Position => [2.7 + x * 1e-3, 42.7 + y * 1e-3];
    const main = [at(0, 0), at(2, 0), at(4, 0), at(6, 0)];
    const up = [at(2, 0), at(3, 2), at(4, 0)], down = [at(2, 0), at(3, -1), at(4, 0)];
    const t = normalizeRelation(rel({ name: 'x' }, [main, up, down]))!;
    expect(t.shape).toBe('branched');
    expect(t.start).toEqual(t.end);
    const all = geometryLength([main, up, down]);
    expect(t.distanceM).toBeGreaterThan(all);
    expect(t.distanceM).toBeLessThan(all * 2);
  });
  it('partes realmente separadas continuam com aviso', () => {
    const t = normalizeRelation(rel({ name: 'x' }, [A, C]))!;
    expect(t.shape).toBe('one_way');
    expect(t.warnings[0]!.detail).toMatch(/2 partes/);
  });
  it('a versão só muda quando o conteúdo muda', () => {
    const a = normalizeRelation(rel({ name: 'x' }, [A, B, C]), '2026-01-01T00:00:00Z')!;
    const b = normalizeRelation(rel({ name: 'x' }, [A, B, C]), '2026-02-01T00:00:00Z')!;
    const c = normalizeRelation(rel({ name: 'y' }, [A, B, C]), '2026-02-01T00:00:00Z')!;
    expect(a.version).toBe(b.version);
    expect(c.version).not.toBe(a.version);
  });
  it('nascente sem indicação de potável recebe aviso', () => {
    const p = normalizePoi({ type: 'node', id: 1, lat: 42, lon: 2, tags: { natural: 'spring' } })!;
    expect(p.kind).toBe('water');
    expect(p.note).toMatch(/não confirmada/);
  });
  it('recusa id malformado sem consultar a rede', async () => {
    expect(await new OsmProvider(['http://invalido'], 'x').getTrail('osm:relation:1);out;', signal)).toBeNull();
  });
});

describe('Rando66 (Geotrek)', () => {
  // Medidas reais da trilha 306056; traçado reduzido.
  const trek: GeotrekTrek = {
    id: 306056, name: 'Au fil du chemin rural, depuis La Bastide', difficulty: 2, duration: 4.25, length_2d: 10101.6, ascent: 606, descent: -606, min_elevation: 605, max_elevation: 856,
    route: 2, departure: 'Entrée du village, La Bastide', labels: [2], update_datetime: '2026-06-29T14:25:58+02:00', published: true,
    geometry: { type: 'LineString', coordinates: [[2.5875236, 42.5467706, 605.2], [2.5900001, 42.5500004, 700], [2.60, 42.56, 856], [2.5875236, 42.5467706, 605]] },
  };
  it('usa medidas oficiais e aponta para a página da fonte', () => {
    const t = normalizeTrek(trek, RANDO66)!;
    expect(t).toMatchObject({ id: 'rando66:306056', distanceM: 10102, durationMin: 255, shape: 'out_and_back', difficulty: 'easy', difficultyEstimated: false, status: 'unknown', officialSourceUrl: 'https://rando66.fr/trek/306056' });
    expect(t.elevation).toMatchObject({ gainM: 606, lossM: 606, maxM: 856 });
    expect(t.elevation.profile.length).toBeGreaterThan(2);
    expect(t.warnings[0]).toMatchObject({ official: true, title: 'Área com risco de incêndio' });
  });
  it('ignora trilha despublicada ou sem traçado', () => {
    expect(normalizeTrek({ ...trek, published: false }, RANDO66)).toBeNull();
    expect(normalizeTrek({ ...trek, geometry: null }, RANDO66)).toBeNull();
  });
  it('vence a mesma trilha do OpenStreetMap, mesmo com outro nome', () => {
    const official = normalizeTrek(trek, RANDO66)!;
    const osm: Trail = { ...official, id: 'osm:relation:1', name: 'PR 12', source: { id: 'osm', label: 'OSM', kind: 'community' } };
    const far: Trail = { ...osm, id: 'osm:relation:2', geometry: { type: 'MultiLineString', coordinates: [[[2.5875, 42.5467], [2.57, 42.53]]] } };
    expect(mergeTrails([osm, far, official]).map((t) => t.id)).toEqual(['rando66:306056', 'osm:relation:2']);
  });
});

describe('nomes', () => {
  const base = async () => ({ ...(await new DemoProvider().getTrail('demo:bosque-modelo'))!, unnamed: true, name: 'Trilha sem nome (OSM 1)' });
  it('usa os municípios do início e do fim', async () => {
    const t = await base();
    const places = ['Fuilla', 'Vernet-les-Bains'];
    expect((await nameTrails([t], async () => places.shift()!))[0]!.name).toBe('De Fuilla a Vernet-les-Bains');
    expect((await nameTrails([t], async () => 'Casteil'))[0]!.name).toBe('Trilha em Casteil');
  });
  it('se o serviço falha ou trava, a trilha continua na lista', async () => {
    const t = await base();
    expect(await nameTrails([t], async () => { throw new Error('fora do ar'); })).toEqual([t]);
    const hang = (_p: Position, s: AbortSignal) => new Promise<null>((_, no) => s.addEventListener('abort', () => no(s.reason)));
    expect(await nameTrails([t], hang, 50)).toEqual([t]);
  });
  it('não mexe em trilha que tem nome', async () => {
    const t = { ...(await base()), unnamed: undefined, name: 'Tour du Canigou' };
    expect((await nameTrails([t], async () => 'X'))[0]!.name).toBe('Tour du Canigou');
  });
});

describe('demonstração e junção', () => {
  const demo = new DemoProvider();
  it('cumpre o contrato e se declara fictícia', async () => {
    const near = await demo.searchNearby({ lat: 42.54, lon: 2.4, radiusM: 60_000 });
    expect(near.length).toBeGreaterThanOrEqual(4);
    for (const t of near) {
      expect(t.source.kind).toBe('demo');
      expect(t.distanceM).toBeGreaterThan(500);
      expect(Math.abs(geometryLength(t.geometry.coordinates) - t.distanceM)).toBeLessThan(2);
    }
    const same = await demo.getTrailUpdates(near[0]!.id, near[0]!.version);
    expect(same).toMatchObject({ changed: false });
  });
  it('a fonte oficial vence a repetida', async () => {
    const [t] = await (demo as TrailProvider).searchNearby({ lat: 42.547, lon: 2.392, radiusM: 5000 }, signal);
    const official: Trail = { ...t!, id: 'park:1', source: { id: 'park', label: 'Parque', kind: 'official' }, name: t!.name.toUpperCase() };
    expect(mergeTrails([t!, official]).map((x) => x.id)).toEqual(['park:1']);
  });
});

it('altimetria com dado ausente é descartada, não vira desnível falso', () => {
  const s = [{ at: 0 }, { at: 100 }, { at: 200 }];
  expect(buildElevation(s, [654.92, 888.9, 2780.61])).toMatchObject({ minM: 655, maxM: 2781, gainM: 2126 });
  expect(buildElevation(s, [600, -99999, 700])).toBeNull();
});
