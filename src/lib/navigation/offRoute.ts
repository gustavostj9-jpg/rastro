import type { LatLon } from '@/types';
import { bearing, nearestOnLines } from '@/lib/geo';

/**
 * Alerta de saída da rota. Máquina de estados pura:
 * approach → on → off → on…  Só alerta quem já esteve na trilha.
 */
export type RouteState = 'approach' | 'on' | 'off' | 'uncertain';

export interface OffRouteMemory {
  state: RouteState;
  strikes: number;
  lastAlertAt: number;
  lastAlertDistance: number;
}
export interface OffRouteReading {
  memory: OffRouteMemory;
  distanceM: number;
  /** Rumo para voltar à trilha. */
  bearing: number;
  alongM: number;
  event: 'left' | 'still-off' | 'returned' | null;
}

export const initialOffRoute: OffRouteMemory = {
  state: 'approach', strikes: 0, lastAlertAt: 0, lastAlertDistance: 0,
};

/** Duas leituras seguidas fora evitam alarme por um único ponto ruim. */
const STRIKES = 2;
const REPEAT_AFTER_MS = 180_000;

export function checkRoute(
  memory: OffRouteMemory,
  lines: LatLon[][],
  pos: LatLon & { accuracy: number },
  tolerance: number,
  now: number,
): OffRouteReading | null {
  const near = nearestOnLines(pos, lines);
  if (!near) return null;
  const d = near.distanceM;
  const base = { distanceM: d, bearing: bearing(pos, near.point), alongM: near.alongM };
  const done = (m: Partial<OffRouteMemory>, event: OffRouteReading['event'] = null): OffRouteReading =>
    ({ ...base, memory: { ...memory, ...m }, event });

  if (d <= tolerance) {
    // Histerese: para declarar “voltou”, precisa estar claramente dentro.
    if (memory.state === 'off' && d > tolerance * 0.7) return done({ strikes: 0 });
    return done({ state: 'on', strikes: 0, lastAlertDistance: 0 }, memory.state === 'off' ? 'returned' : null);
  }
  if (memory.state === 'approach') return done({});
  // A imprecisão explica o desvio inteiro: não dá para afirmar que saiu.
  if (pos.accuracy >= d && memory.state !== 'off') return done({ state: 'uncertain', strikes: 0 });

  if (memory.state === 'off') {
    const farther = d >= memory.lastAlertDistance + tolerance * 2;
    if (farther || now - memory.lastAlertAt >= REPEAT_AFTER_MS)
      return done({ lastAlertAt: now, lastAlertDistance: d }, 'still-off');
    return done({});
  }
  const strikes = memory.strikes + 1;
  if (strikes >= STRIKES)
    return done({ state: 'off', strikes: 0, lastAlertAt: now, lastAlertDistance: d }, 'left');
  return done({ strikes });
}
