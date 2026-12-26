import type { ActivityPoint, LatLon } from '@/types';
import { bearing, distance, lineLength, nearestOnLines, pointAlong } from '@/lib/geo';

/**
 * “Seguir caminho percorrido”: devolve a pessoa ao início só por terreno que ela já pisou.
 * Funciona inteiramente com pontos salvos no aparelho.
 */

export interface ReturnPath {
  /** Da posição mais recente até o início. */
  line: LatLon[];
  lengthM: number;
  /** Trechos (índices em `line`) em que o GPS falhou ou houve pausa: a reta não é um caminho conhecido. */
  gaps: { from: number; to: number; lengthM: number }[];
}

/** Dois pontos só contam como “mesmo lugar” a esta distância. Curto de propósito: ziguezagues ficam a 15–30 m. */
const SAME_PLACE_M = 10;
const SAME_ALTITUDE_M = 8;
/** Só corta voltas maiores que isto. */
const MIN_LOOP_M = 120;

export function buildReturnPath(points: ActivityPoint[]): ReturnPath {
  if (points.length === 0) return { line: [], lengthM: 0, gaps: [] };

  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1]! + distance(points[i - 1]!, points[i]!));

  // Grade espacial para achar passagens antigas pelo mesmo ponto sem comparar todos com todos.
  const cell = 0.00015;
  const grid = new Map<string, number[]>();
  const key = (y: number, x: number) => `${y}:${x}`;
  const cy = (p: LatLon) => Math.floor(p.lat / cell);
  const cx = (p: LatLon) => Math.floor(p.lon / cell);
  points.forEach((p, i) => {
    const k = key(cy(p), cx(p));
    const list = grid.get(k);
    if (list) list.push(i); else grid.set(k, [i]);
  });

  const line: LatLon[] = [];
  const gaps: ReturnPath['gaps'] = [];
  let i = points.length - 1;
  while (i >= 0) {
    const p = points[i]!;
    line.push({ lat: p.lat, lon: p.lon });

    // Se já passou por aqui antes, volta direto àquela passagem: evita refazer uma volta inteira.
    let jump = i;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (const j of grid.get(key(cy(p) + dy, cx(p) + dx)) ?? []) {
          if (j >= jump || cum[i]! - cum[j]! < MIN_LOOP_M) continue;
          const q = points[j]!;
          const sameLevel = p.altitude == null || q.altitude == null
            || Math.abs(p.altitude - q.altitude) <= SAME_ALTITUDE_M;
          if (sameLevel && distance(p, q) <= SAME_PLACE_M) jump = j;
        }
      }
    }
    if (jump < i) { i = jump; continue; }

    if (p.gap && i > 0) {
      gaps.push({ from: line.length - 1, to: line.length, lengthM: cum[i]! - cum[i - 1]! });
    }
    i--;
  }
  return { line, lengthM: lineLength(line), gaps };
}

export interface ReturnGuidance {
  /** Metros até o início, seguindo o traço. */
  remainingM: number;
  /** Metros entre a pessoa e o traço. */
  offPathM: number;
  /** Rumo a seguir agora. */
  bearing: number;
  target: LatLon;
  progressM: number;
  arrived: boolean;
  /** Está dentro (ou a menos de 40 m) de um trecho sem registro. */
  inGap: boolean;
}

const LOOKAHEAD_M = 25;
const ARRIVAL_M = 25;

/**
 * `progressM` é o avanço da chamada anterior. A busca local impede que, onde o caminho cruza a si mesmo,
 * a orientação pule para outro trecho; se a pessoa se afastou de verdade, procura no traço inteiro.
 */
export function guideReturn(path: ReturnPath, pos: LatLon, progressM = 0): ReturnGuidance | null {
  if (path.line.length === 0) return null;
  const start = path.line[path.line.length - 1]!;
  const lines = [path.line];
  let near = nearestOnLines(pos, lines, { fromM: progressM - 60, toM: progressM + 250 });
  if (!near || near.distanceM > 25) {
    const global = nearestOnLines(pos, lines);
    if (global && (!near || global.distanceM < near.distanceM - 20)) near = global;
  }
  if (!near) return null;

  const remainingM = Math.max(0, path.lengthM - near.alongM);
  // Longe do traço: primeiro voltar a ele. Perto: olhar um pouco adiante.
  const target = near.distanceM > 30
    ? near.point
    : pointAlong(path.line, Math.min(path.lengthM, near.alongM + LOOKAHEAD_M));
  const toStart = distance(pos, start);
  let along = 0;
  let inGap = false;
  for (const g of path.gaps) {
    along = lineLength(path.line.slice(0, g.from + 1));
    if (near.alongM >= along - 40 && near.alongM <= along + g.lengthM) inGap = true;
  }
  return {
    remainingM, offPathM: near.distanceM, target, progressM: near.alongM, inGap,
    bearing: bearing(pos, target),
    arrived: toStart <= ARRIVAL_M && remainingM <= 60,
  };
}
