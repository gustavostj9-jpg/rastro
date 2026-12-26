import { describe, expect, it } from 'vitest';
import type { ActivityPoint, LatLon } from '@/types';
import { distance } from '@/lib/geo';
import { buildReturnPath, guideReturn } from './backtrack';
import { checkRoute, initialOffRoute, type OffRouteReading } from './offRoute';
import { trailProgress } from './progress';

const LAT = 42.5, LON = 2.4;
const mLat = 1 / 111_195, mLon = mLat / Math.cos((LAT * Math.PI) / 180);
const at = (x: number, y: number): LatLon => ({ lat: LAT + y * mLat, lon: LON + x * mLon });
const pts = (xy: [number, number][], alt: (i: number) => number | null = () => null): ActivityPoint[] =>
  xy.map(([x, y], i) => ({ ...at(x, y), activityId: 'a', seq: i, accuracy: 5, altitude: alt(i), speed: null, heading: null, timestamp: i * 1000 }));
const range = (a: number, b: number, step: number) => Array.from({ length: Math.floor(Math.abs(b - a) / step) + 1 }, (_, i) => a + Math.sign(b - a) * i * step);

describe('voltar ao início', () => {
  it('inverte o caminho e chega ao ponto inicial', () => {
    const p = pts(range(0, 1000, 10).map((x) => [x, 0]));
    const path = buildReturnPath(p);
    expect(path.lengthM).toBeCloseTo(1000, 0);
    expect(distance(path.line.at(-1)!, at(0, 0))).toBeLessThan(1);
  });
  it('quem já voltou metade não é mandado de novo ao fim', () => {
    const p = pts([...range(0, 1000, 10), ...range(990, 400, 10)].map((x) => [x, 0]));
    expect(buildReturnPath(p).lengthM).toBeLessThan(430);
  });
  it('corta uma volta em círculo já feita', () => {
    const loop = range(0, 350, 10).map((d): [number, number] => [500 + 100 * Math.sin((d * Math.PI) / 180), 100 - 100 * Math.cos((d * Math.PI) / 180)]);
    const p = pts([...range(0, 500, 10).map((x): [number, number] => [x, 0]), ...loop, ...range(510, 700, 10).map((x): [number, number] => [x, 0])]);
    expect(buildReturnPath(p).lengthM).toBeLessThan(760);
  });
  it('não corta ziguezague de montanha', () => {
    const xy: [number, number][] = [];
    for (let leg = 0; leg < 6; leg++) for (const x of leg % 2 ? range(100, 0, 10) : range(0, 100, 10)) xy.push([x, leg * 18]);
    const total = buildReturnPath(pts(xy)).lengthM;
    expect(total).toBeGreaterThan(640);
  });
  it('não junta passagens em alturas diferentes', () => {
    const xy = [...range(0, 200, 10), ...range(190, 0, 10)].map((x): [number, number] => [x, x === 0 ? 0 : 3]);
    expect(buildReturnPath(pts(xy, (i) => i * 5)).lengthM).toBeGreaterThan(350);
  });
  it('avisa sobre o trecho sem registro', () => {
    const p = pts([[0, 0], [50, 0], [600, 0], [650, 0]]);
    p[2]!.gap = 'signal';
    const path = buildReturnPath(p);
    expect(path.gaps).toHaveLength(1);
    expect(path.gaps[0]!.lengthM).toBeCloseTo(550, 0);
    expect(guideReturn(path, at(300, 0))!.inGap).toBe(true);
    expect(guideReturn(path, at(20, 0))!.inGap).toBe(false);
  });
  it('orienta passo a passo até chegar', () => {
    const xy = [...range(0, 500, 10).map((x): [number, number] => [x, 0]), ...range(10, 300, 10).map((y): [number, number] => [500, y])];
    const path = buildReturnPath(pts(xy));
    let progress = 0, remaining = Infinity;
    for (const [x, y] of [...xy].reverse()) {
      const g = guideReturn(path, at(x + 4, y - 3), progress)!;
      progress = g.progressM;
      expect(g.remainingM).toBeLessThanOrEqual(remaining + 5);
      remaining = g.remainingM;
    }
    const first = guideReturn(path, at(500, 300), 0)!;
    expect(first.bearing).toBeCloseTo(180, 0); // sul
    expect(first.arrived).toBe(false);
    expect(guideReturn(path, at(3, 3), progress)!.arrived).toBe(true);
  });
  it('onde o caminho cruza a si mesmo, não pula de trecho', () => {
    // Forma de 8 com desnível: as passagens se cruzam no mapa, não no terreno.
    const xy = [...range(0, 300, 10).map((x): [number, number] => [x, 0]), ...range(10, 200, 10).map((y): [number, number] => [300, y]),
      ...range(290, 150, 10).map((x): [number, number] => [x, 200]), ...range(190, -200, 10).map((y): [number, number] => [150, y])];
    const path = buildReturnPath(pts(xy, (i) => i * 3));
    const g = guideReturn(path, at(150, 0), 200)!;
    expect(g.progressM).toBeLessThan(260);
  });
});

describe('saída da rota', () => {
  const line = [[at(0, 0), at(2000, 0)]];
  const run = (ys: [number, number?][], tol = 50, stepMs = 5000) => {
    let memory = initialOffRoute; const events: (OffRouteReading['event'])[] = []; let last: OffRouteReading | null = null;
    ys.forEach(([y, accuracy = 6], i) => {
      last = checkRoute(memory, line, { ...at(500, y), accuracy }, tol, 1_000_000 + i * stepMs)!;
      memory = last.memory; events.push(last.event);
    });
    return { events, last: last! as OffRouteReading, memory };
  };
  it('não alerta quem ainda está indo até a trilha', () => {
    expect(run([[400], [300], [200], [100]]).events.every((e) => e === null)).toBe(true);
  });
  it('alerta na segunda leitura fora e indica o rumo de volta', () => {
    const r = run([[0], [80], [85]]);
    expect(r.events).toEqual([null, null, 'left']);
    expect(r.last.bearing).toBeCloseTo(180, 0);
  });
  it('um ponto ruim isolado não dispara alerta', () => {
    expect(run([[0], [80], [5], [80], [5]]).events.every((e) => e === null)).toBe(true);
  });
  it('GPS impreciso não vira alerta falso', () => {
    const r = run([[0], [80, 95], [80, 95], [80, 95]]);
    expect(r.events.every((e) => e === null)).toBe(true);
    expect(r.memory.state).toBe('uncertain');
  });
  it('não repete o alerta a cada leitura, mas insiste depois de 3 minutos', () => {
    const r = run([[0], ...Array.from({ length: 50 }, (): [number] => [90])]);
    expect(r.events.filter(Boolean)).toEqual(['left', 'still-off']);
  });
  it('alerta de novo se a pessoa se afasta bastante e avisa quando ela volta', () => {
    expect(run([[0], [80], [80], [190], [10]]).events).toEqual([null, null, 'left', 'still-off', 'returned']);
  });
  it('respeita a tolerância escolhida', () => {
    expect(run([[0], [40], [40]], 25).events).toContain('left');
    expect(run([[0], [80], [80]], 100).events).not.toContain('left');
  });
});

it('em ida e volta, o avanço distingue a ida da volta', () => {
  const lines = [[at(0, 0), at(1000, 0), at(0, 0)]];
  let p = 0;
  for (const x of [0, 200, 400, 600, 800, 1000]) p = trailProgress(lines, at(x, 2), p, 50);
  expect(p).toBeCloseTo(1000, -1);
  for (const x of [800, 600]) p = trailProgress(lines, at(x, 2), p, 50);
  expect(p).toBeCloseTo(1400, -1);
});
