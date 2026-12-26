import type { LatLon, Trail, TrailElevation } from '@/types';
import { elevationGainLoss, estimateDurationMin, inBBox, lineLength, pointAlong, toLatLon } from '@/lib/geo';
import { withVersion } from '@/lib/providers/version';

/**
 * Desnível pelo serviço altimétrico da Géoplateforme (IGN). Sem chave; limite público de 5 req/s por IP,
 * por isso só roda ao abrir uma trilha ou montar um pacote, nunca para a lista inteira.
 */
const ENDPOINT = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json';
const METROPOLITAN_FRANCE: [number, number, number, number] = [-5.2, 41.3, 9.7, 51.2];
const SAMPLES = 150;
const SOURCE_LABEL = 'IGN RGE ALTI';

export function sampleLine(line: LatLon[], count: number): { at: number; p: LatLon }[] {
  const total = lineLength(line);
  return Array.from({ length: count }, (_, i) => {
    const at = (total * i) / (count - 1);
    return { at, p: pointAlong(line, at) };
  });
}

export function buildElevation(samples: { at: number }[], alts: number[]): TrailElevation | null {
  // -99999 = sem dado. Um buraco no meio falsearia o desnível, então descartamos tudo.
  if (alts.length !== samples.length || alts.some((a) => !Number.isFinite(a) || a < -500)) return null;
  const { gain, loss } = elevationGainLoss(alts);
  return {
    gainM: gain, lossM: loss, minM: Math.round(Math.min(...alts)), maxM: Math.round(Math.max(...alts)),
    profile: samples.map((s, i) => [Math.round(s.at), Math.round(alts[i]!)]), source: SOURCE_LABEL,
  };
}

/** Devolve a trilha com desnível, ou a própria trilha se o serviço falhar. Nunca lança erro. */
export async function enrichElevation(trail: Trail, signal: AbortSignal): Promise<Trail> {
  const lines = trail.geometry.coordinates;
  // Com lacunas, o perfil somaria subidas que não existem no caminho.
  if (trail.elevation.gainM != null || lines.length !== 1) return trail;
  if (process.env.ENABLE_IGN_ELEVATION === 'false') return trail;
  const line = lines[0]!.map(toLatLon);
  if (!inBBox(line[0]!, METROPOLITAN_FRANCE)) return trail;
  try {
    const samples = sampleLine(line, Math.min(SAMPLES, Math.max(20, Math.round(trail.distanceM / 40))));
    const q = new URLSearchParams({
      lon: samples.map((s) => s.p.lon.toFixed(5)).join('|'), lat: samples.map((s) => s.p.lat.toFixed(5)).join('|'),
      resource: 'ign_rge_alti_wld', delimiter: '|', zonly: 'true',
    });
    const res = await fetch(`${ENDPOINT}?${q}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]), next: { revalidate: 30 * 86400 },
    });
    if (!res.ok) return trail;
    const elevation = buildElevation(samples, ((await res.json()) as { elevations: number[] }).elevations ?? []);
    if (!elevation) return trail;
    const { version: _old, ...rest } = trail;
    void _old;
    return withVersion({ ...rest, elevation, durationMin: estimateDurationMin(trail.distanceM, elevation.gainM, elevation.lossM) });
  } catch {
    return trail;
  }
}

