import type { Trail } from '@/types';
import { distance, toLatLon } from '@/lib/geo';
import { KIND_PRIORITY } from './types';

const norm = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Mesma trilha em duas fontes: fica a mais oficial. Exige nome igual, início próximo e extensão parecida. */
export function mergeTrails(trails: Trail[]): Trail[] {
  const kept: Trail[] = [];
  for (const t of [...trails].sort((a, b) => KIND_PRIORITY[a.source.kind] - KIND_PRIORITY[b.source.kind])) {
    const twin = kept.some((k) =>
      k.source.id !== t.source.id && norm(k.name) === norm(t.name)
      && distance(toLatLon(k.start), toLatLon(t.start)) < 1000
      && Math.abs(k.distanceM - t.distanceM) < Math.max(k.distanceM, t.distanceM) * 0.2);
    if (!twin) kept.push(t);
  }
  return kept;
}
