import type { BBox, PointOfInterest, SourceKind, Trail, TrailSource, TrailUpdate } from '@/types';

export interface NearbyQuery {
  lat: number;
  lon: number;
  radiusM: number;
}

/**
 * Contrato de toda fonte de trilhas. Cada integração devolve dados já normalizados;
 * nenhum formato externo passa daqui para dentro.
 */
export interface TrailProvider {
  readonly source: TrailSource;
  /** Prefixo dos ids: `${idPrefix}:...`. Único no registro. */
  readonly idPrefix: string;
  /** Evita consultar uma fonte onde ela não tem dados (ex.: um parque francês no Brasil). */
  covers(lat: number, lon: number): boolean;
  searchNearby(query: NearbyQuery, signal: AbortSignal): Promise<Trail[]>;
  getTrail(id: string, signal: AbortSignal): Promise<Trail | null>;
  getTrailUpdates(id: string, sinceVersion: string | null, signal: AbortSignal): Promise<TrailUpdate | null>;
  getPointsOfInterest(bbox: BBox, signal: AbortSignal): Promise<PointOfInterest[]>;
}

/** Fonte oficial vence comunitária, que vence demonstração. */
export const KIND_PRIORITY: Record<SourceKind, number> = { official: 0, community: 1, demo: 2 };

/** Comparação por versão: serve à maioria das fontes, que não têm um endpoint próprio de mudanças. */
export function diffUpdate(trail: Trail, sinceVersion: string | null): TrailUpdate {
  const changed = trail.version !== sinceVersion;
  return {
    trailId: trail.id, version: trail.version, changed, status: trail.status, warnings: trail.warnings,
    lastUpdated: trail.lastUpdated, lastChecked: trail.lastChecked, ...(changed ? { trail } : {}),
  };
}
