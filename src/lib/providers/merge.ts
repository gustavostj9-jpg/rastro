import type { Trail } from '@/types';
import { distance, overlap, toLatLon } from '@/lib/geo';
import { KIND_PRIORITY } from './types';

const norm = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Mesma trilha em duas fontes: fica a mais oficial. Vale nome igual com início próximo, ou traçado quase idêntico. */
export function mergeTrails(trails: Trail[]): Trail[] {
  const kept: Trail[] = [];
  for (const t of [...trails].sort((a, b) => KIND_PRIORITY[a.source.kind] - KIND_PRIORITY[b.source.kind])) {
    const twin = kept.some((k) =>
      k.source.id !== t.source.id && ((norm(k.name) === norm(t.name)
      && distance(toLatLon(k.start), toLatLon(t.start)) < 1000
      && Math.abs(k.distanceM - t.distanceM) < Math.max(k.distanceM, t.distanceM) * 0.2)
      || (k.source.kind === 'official' && distance(toLatLon(k.start), toLatLon(t.start)) < 10_000
        && overlap(t.geometry.coordinates, k.geometry.coordinates) >= 0.85
        && overlap(k.geometry.coordinates, t.geometry.coordinates) >= 0.85)));
    if (!twin) kept.push(t);
  }
  return kept;
}
