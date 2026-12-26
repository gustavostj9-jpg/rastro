import type { LatLon } from '@/types';
import { nearestOnLines } from '@/lib/geo';

/**
 * Avanço na trilha planejada. Em “ida e volta” a linha passa duas vezes pelo mesmo lugar;
 * por isso procura perto do avanço anterior antes de procurar na trilha inteira.
 */
export function trailProgress(lines: LatLon[][], pos: LatLon, previousM: number, tolerance: number): number {
  const ahead = nearestOnLines(pos, lines, { fromM: previousM, toM: previousM + 400 });
  const behind = nearestOnLines(pos, lines, { fromM: previousM - 100, toM: previousM });
  // Empate (ponta de uma ida e volta) resolve a favor de avançar; só recua se for claramente mais perto.
  const near = behind && (!ahead || behind.distanceM + 8 < ahead.distanceM) ? behind : ahead;
  if (near && near.distanceM <= tolerance) return near.alongM;
  const any = nearestOnLines(pos, lines);
  return any && any.distanceM <= tolerance ? any.alongM : previousM;
}
