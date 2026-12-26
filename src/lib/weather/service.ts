import type { Trail } from '@/types';
import { db } from '@/lib/offline/db';
import { openMeteoUrl, parseOpenMeteo } from './sources';
import type { Forecast, Vigilance } from './types';

export interface TrailWeather { id: string; forecast: Forecast; vigilance: Vigilance | null }

export const savedWeather = async (id: string): Promise<TrailWeather | null> => ((await (await db()).get('weather', id)) ?? null);

/**
 * Pede direto do aparelho: a cota gratuita do Open-Meteo é por endereço, e servidores compartilhados a esgotam.
 * Se falhar, nosso servidor busca na MET Norway.
 */
async function fetchForecast(lat: number, lon: number, elevationM: number | null): Promise<Forecast> {
  try {
    const res = await fetch(openMeteoUrl(lat, lon, elevationM), { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(String(res.status));
    return parseOpenMeteo(await res.json(), lat, lon, elevationM);
  } catch {
    const res = await fetch(`/api/weather?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}${elevationM != null ? `&elevation=${Math.round(elevationM)}` : ''}`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error('Previsão indisponível');
    return (await res.json()) as Forecast;
  }
}
async function fetchVigilance(lat: number, lon: number): Promise<Vigilance | null> {
  try {
    const res = await fetch(`/api/weather/vigilance?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, { signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as { vigilance: Vigilance | null }).vigilance : null;
  } catch { return null; }
}

/** Busca e guarda: na trilha, sem rede, vale a última previsão com a hora em que foi feita. */
export async function refreshWeather(trail: Pick<Trail, 'id' | 'start' | 'elevation'>): Promise<TrailWeather> {
  const [lon, lat] = trail.start;
  const [forecast, vigilance] = await Promise.all([fetchForecast(lat, lon, trail.elevation.maxM), fetchVigilance(lat, lon)]);
  const row = { id: trail.id, forecast, vigilance };
  await (await db()).put('weather', row).catch(() => undefined);
  return row;
}
