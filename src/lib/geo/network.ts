import type { Position } from '@/types';
import { distance, lineLength, toLatLon } from '@/lib/geo';

/**
 * Trilhas com bifurcações: um acesso que chega a um anel, desvios até um mirante…
 * As linhas se encontram no meio, não só nas pontas. Aqui viram um grafo, para saber o que
 * está mesmo desconectado e montar um percurso contínuo que passa por tudo e volta ao início.
 */
export interface NetworkResult {
  /** Partes que não encostam umas nas outras. */
  components: number;
  /** Linhas sem os tocos de poucos metros. */
  lines: Position[][];
  /** Percurso contínuo do início ao início, só por trechos existentes. null se não der para montar. */
  tour: Position[] | null;
}

interface Edge { a: string; b: string; pts: Position[]; len: number }

const key = (p: Position) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
const gapM = (a: Position, b: Position) => distance(toLatLon(a), toLatLon(b));
const STUB_M = 30;
const MAX_EDGES = 400;

/** Pontas a poucos metros de outra linha (ou da própria, num anel) são levadas até ela. */
function snapEnds(lines: Position[][], joinM: number): Position[][] {
  return lines.map((line, i) => {
    const fix = (end: Position, own: Position[]): Position | null => {
      let best: Position | null = null, bestD = joinM;
      const consider = (p: Position) => { const d = gapM(end, p); if (d < bestD) { bestD = d; best = p; } };
      lines.forEach((l, j) => { if (j !== i) l.forEach(consider); });
      let along = 0;
      for (let k = 1; k < own.length; k++) { along += gapM(own[k - 1]!, own[k]!); if (along > joinM * 3) consider(own[k]!); }
      return best && key(best) !== key(end) ? best : null;
    };
    const head = fix(line[0]!, line);
    const tail = fix(line[line.length - 1]!, [...line].reverse());
    return [...(head ? [head] : []), ...line, ...(tail ? [tail] : [])];
  });
}

function split(lines: Position[][]): Edge[] {
  const seen = new Map<string, number>();
  for (const l of lines) l.forEach((p, i) => seen.set(key(p), (seen.get(key(p)) ?? 0) + (i === 0 || i === l.length - 1 ? 2 : 1)));
  const edges: Edge[] = [];
  for (const l of lines) {
    let pts = [l[0]!];
    for (let i = 1; i < l.length; i++) {
      pts.push(l[i]!);
      if (seen.get(key(l[i]!))! > 1) {
        const len = lineLength(pts.map(toLatLon));
        if (len > 0) edges.push({ a: key(pts[0]!), b: key(l[i]!), pts, len });
        pts = [l[i]!];
      }
    }
  }
  return edges;
}

const degrees = (edges: Edge[]) => {
  const d = new Map<string, number>();
  for (const e of edges) for (const v of [e.a, e.b]) d.set(v, (d.get(v) ?? 0) + 1);
  return d;
};

function reach(edges: Edge[], from: string): Set<string> {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    adj.set(e.a, [...(adj.get(e.a) ?? []), e.b]);
    adj.set(e.b, [...(adj.get(e.b) ?? []), e.a]);
  }
  const seen = new Set([from]), stack = [from];
  while (stack.length) for (const n of adj.get(stack.pop()!) ?? []) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  return seen;
}

/** Caminho mais curto de `from` até o alvo mais próximo, como lista de trechos. */
function shortestTo(edges: Edge[], from: string, targets: Set<string>): { to: string; via: Edge[] } | null {
  const adj = new Map<string, Edge[]>();
  for (const e of edges) { adj.set(e.a, [...(adj.get(e.a) ?? []), e]); adj.set(e.b, [...(adj.get(e.b) ?? []), e]); }
  const dist = new Map([[from, 0]]), prev = new Map<string, { v: string; e: Edge }>(), done = new Set<string>();
  for (;;) {
    let v: string | null = null, best = Infinity;
    for (const [k, d] of dist) if (!done.has(k) && d < best) { v = k; best = d; }
    if (v == null) return null;
    done.add(v);
    if (v !== from && targets.has(v)) {
      const via: Edge[] = [];
      for (let c = v; c !== from; ) { const p = prev.get(c)!; via.push(p.e); c = p.v; }
      return { to: v, via };
    }
    for (const e of adj.get(v) ?? []) {
      const n = e.a === v ? e.b : e.a, d = best + e.len;
      if (d < (dist.get(n) ?? Infinity)) { dist.set(n, d); prev.set(n, { v, e }); }
    }
  }
}

/**
 * Percurso que cobre todos os trechos e fecha no início. Num cruzamento com número ímpar de saídas é
 * inevitável repetir algum trecho: repete os mais curtos entre cruzamentos assim e segue o circuito de Euler.
 */
function buildTour(edges: Edge[], start: string): Position[] | null {
  const odd = new Set([...degrees(edges)].filter(([, n]) => n % 2).map(([v]) => v));
  const repeated = new Set<Edge>();
  while (odd.size) {
    const v = odd.has(start) ? start : [...odd][0]!;
    odd.delete(v);
    const path = shortestTo(edges, v, odd);
    if (!path) return null;
    odd.delete(path.to);
    // Repetir duas vezes o mesmo trecho extra se anula.
    for (const e of path.via) if (!repeated.delete(e)) repeated.add(e);
  }
  const walk = [...edges, ...[...repeated].map((e) => ({ ...e }))];
  const adj = new Map<string, Edge[]>();
  for (const e of walk) { adj.set(e.a, [...(adj.get(e.a) ?? []), e]); if (e.a !== e.b) adj.set(e.b, [...(adj.get(e.b) ?? []), e]); }
  const used = new Set<Edge>();
  const stack: { v: string; via: Position[] }[] = [{ v: start, via: [] }];
  const legs: Position[][] = [];
  while (stack.length) {
    const top = stack[stack.length - 1]!;
    const e = adj.get(top.v)?.find((x) => !used.has(x));
    if (e) {
      used.add(e);
      const forward = e.a === top.v;
      stack.push({ v: forward ? e.b : e.a, via: forward ? e.pts : [...e.pts].reverse() });
    } else { legs.push(top.via); stack.pop(); }
  }
  if (used.size !== walk.length) return null;
  return legs.reverse().filter((l) => l.length).reduce<Position[]>((all, l) => [...all, ...(all.length ? l.slice(1) : l)], []);
}

export function analyzeNetwork(input: Position[][], joinM = 15): NetworkResult {
  if (input.length < 2) return { components: input.length, lines: input, tour: null };
  const start = key(input[0]![0]!);
  const snapped = snapEnds(input, joinM);
  let edges = split(snapped);
  if (!edges.length || edges.length > MAX_EDGES) return { components: 1, lines: input, tour: null };

  for (let again = true; again; ) {
    const d = degrees(edges);
    const keep = edges.filter((e) => e.len >= STUB_M || e.a === start || e.b === start || (d.get(e.a)! > 1 && d.get(e.b)! > 1));
    again = keep.length < edges.length && keep.length > 0;
    if (again) edges = keep;
  }
  let components = 0;
  const left = new Set(edges.flatMap((e) => [e.a, e.b]));
  while (left.size) { components++; for (const v of reach(edges, [...left][0]!)) left.delete(v); }

  const first = edges.some((e) => e.a === start || e.b === start) ? start : edges[0]!.a;
  return { components, lines: edges.map((e) => e.pts), tour: components === 1 ? buildTour(edges, first) : null };
}
