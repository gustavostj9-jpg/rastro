import type { BBox, LatLon, Position } from '@/types';

const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export const toLatLon = (p: Position): LatLon => ({ lon: p[0], lat: p[1] });
export const toPosition = (p: LatLon): Position => [p.lon, p.lat];

export function distance(a: LatLon, b: LatLon): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rumo inicial de a para b, 0–360° a partir do norte verdadeiro. */
export function bearing(a: LatLon, b: LatLon): number {
  const dLon = rad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(rad(b.lat));
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(dLon);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

export function lineLength(line: LatLon[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += distance(line[i - 1]!, line[i]!);
  return total;
}

export const geometryLength = (lines: Position[][]): number =>
  lines.reduce((sum, l) => sum + lineLength(l.map(toLatLon)), 0);

export interface NearestResult {
  /** Distância até a linha, em metros. */
  distanceM: number;
  /** Ponto mais próximo sobre a linha. */
  point: LatLon;
  /** Distância percorrida ao longo da linha até esse ponto. */
  alongM: number;
  lineIndex: number;
  segmentIndex: number;
}

/** Projeção em plano local: erro desprezível nas distâncias de caminhada. */
function projectOnSegment(p: LatLon, a: LatLon, b: LatLon, tMin = 0, tMax = 1) {
  const kx = Math.cos(rad(p.lat)) * R * (Math.PI / 180);
  const ky = R * (Math.PI / 180);
  const ax = (a.lon - p.lon) * kx, ay = (a.lat - p.lat) * ky;
  const bx = (b.lon - p.lon) * kx, by = (b.lat - p.lat) * ky;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(tMin, Math.min(tMax, -(ax * dx + ay * dy) / len2));
  const cx = ax + t * dx, cy = ay + t * dy;
  return {
    t,
    d: Math.hypot(cx, cy),
    point: { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) },
  };
}

/** Ponto mais próximo. `window` limita a busca a um intervalo ao longo da linha. */
export function nearestOnLines(
  p: LatLon,
  lines: LatLon[][],
  window?: { fromM: number; toM: number },
): NearestResult | null {
  let best: NearestResult | null = null;
  let along = 0;
  lines.forEach((line, lineIndex) => {
    if (line.length === 1) {
      const d = distance(p, line[0]!);
      if (!best || d < best.distanceM)
        best = { distanceM: d, point: line[0]!, alongM: along, lineIndex, segmentIndex: 0 };
    }
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!, b = line[i]!;
      const len = distance(a, b);
      if (!window || (along + len >= window.fromM && along <= window.toM)) {
        const clip = window && len > 0
          ? [Math.max(0, (window.fromM - along) / len), Math.min(1, (window.toM - along) / len)] as const
          : [0, 1] as const;
        const r = projectOnSegment(p, a, b, ...clip);
        if (!best || r.d < best.distanceM)
          best = { distanceM: r.d, point: r.point, alongM: along + r.t * len, lineIndex, segmentIndex: i - 1 };
      }
      along += len;
    }
  });
  return best;
}

/** Ponto a `target` metros do começo da linha. */
export function pointAlong(line: LatLon[], target: number): LatLon {
  let along = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const len = distance(a, b);
    if (along + len >= target && len > 0) {
      const t = Math.max(0, (target - along) / len);
      return { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) };
    }
    along += len;
  }
  return line[line.length - 1]!;
}

export function bboxOf(points: LatLon[]): BBox {
  let w = 180, s = 90, e = -180, n = -90;
  for (const p of points) {
    w = Math.min(w, p.lon); e = Math.max(e, p.lon);
    s = Math.min(s, p.lat); n = Math.max(n, p.lat);
  }
  return [w, s, e, n];
}

export function padBBox([w, s, e, n]: BBox, meters: number): BBox {
  const dLat = deg(meters / R);
  const dLon = dLat / Math.max(0.01, Math.cos(rad((s + n) / 2)));
  return [w - dLon, s - dLat, e + dLon, n + dLat];
}

export const inBBox = (p: LatLon, [w, s, e, n]: BBox) =>
  p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n;

/** Ganho e perda com histerese: ignora oscilações menores que `threshold`. */
export function elevationGainLoss(alts: number[], threshold = 5) {
  let gain = 0, loss = 0;
  let ref = alts[0] ?? 0;
  for (const a of alts) {
    if (a - ref >= threshold) { gain += a - ref; ref = a; }
    else if (ref - a >= threshold) { loss += ref - a; ref = a; }
  }
  return { gain: Math.round(gain), loss: Math.round(loss) };
}

/** Tempo de marcha: 4 km/h no plano, 300 m/h subindo, 500 m/h descendo (DIN 33466). */
export function estimateDurationMin(distanceM: number, gainM: number | null, lossM: number | null): number {
  const horizontal = distanceM / 4000;
  const vertical = (gainM ?? 0) / 300 + (lossM ?? 0) / 500;
  return Math.round((Math.max(horizontal, vertical) + Math.min(horizontal, vertical) / 2) * 60);
}

const CARDINALS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
export const cardinal = (b: number) => CARDINALS[Math.round((((b % 360) + 360) % 360) / 45) % 8]!;

/** Douglas-Peucker: tira pontos que mudam o traçado menos que `toleranceM`. Mantém a altitude. */
export function simplifyLine(line: Position[], toleranceM = 3): Position[] {
  if (line.length < 3) return line;
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1, best = toleranceM;
    for (let i = a + 1; i < b; i++) {
      const d = projectOnSegment(toLatLon(line[i]!), toLatLon(line[a]!), toLatLon(line[b]!)).d;
      if (d > best) { best = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return line.filter((_, i) => keep[i]);
}

/** Fração de `line` que passa a até `withinM` de `other`. */
export function overlap(line: Position[][], other: Position[][], withinM = 40, samples = 25): number {
  const pts = line.flat();
  if (!pts.length) return 0;
  const target = other.map((l) => l.map(toLatLon));
  let hit = 0;
  for (let i = 0; i < samples; i++) {
    const p = toLatLon(pts[Math.round((i / (samples - 1)) * (pts.length - 1))]!);
    if ((nearestOnLines(p, target)?.distanceM ?? Infinity) <= withinM) hit++;
  }
  return hit / samples;
}
