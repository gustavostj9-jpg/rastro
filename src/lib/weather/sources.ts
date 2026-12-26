import { windChill } from './assess';
import type { Forecast, HourForecast, Sky } from './types';

const HOURS = 60;

/** Códigos WMO do Open-Meteo. */
export function skyFromWmo(code: number): Sky {
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 51) return 'rain';
  if (code >= 45) return 'fog';
  return code <= 1 ? 'clear' : 'cloud';
}
/** Símbolos da MET Norway, como `lightrainshowersandthunder_day`. */
export function skyFromMet(symbol: string): Sky {
  if (symbol.includes('thunder')) return 'storm';
  if (symbol.includes('snow') || symbol.includes('sleet')) return 'snow';
  if (symbol.includes('rain')) return 'rain';
  if (symbol.startsWith('fog')) return 'fog';
  return symbol.startsWith('clearsky') || symbol.startsWith('fair') ? 'clear' : 'cloud';
}

export function openMeteoUrl(lat: number, lon: number, elevationM: number | null) {
  const q = new URLSearchParams({
    latitude: lat.toFixed(2), longitude: lon.toFixed(2), ...(elevationM != null ? { elevation: String(Math.round(elevationM)) } : {}),
    hourly: 'temperature_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m', timeformat: 'unixtime', forecast_days: '3', wind_speed_unit: 'kmh',
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}
interface OpenMeteoBody { hourly?: { time: number[]; temperature_2m: number[]; precipitation: number[]; weather_code: number[]; wind_speed_10m: number[]; wind_gusts_10m: number[] } }

export function parseOpenMeteo(body: OpenMeteoBody, lat: number, lon: number, elevationM: number | null, now = Date.now()): Forecast {
  const h = body.hourly;
  if (!h?.time?.length) throw new Error('Previsão vazia');
  const hours: HourForecast[] = [];
  h.time.forEach((t, i) => {
    const tempC = h.temperature_2m[i], wind = h.wind_speed_10m[i];
    if (tempC == null || wind == null || t * 1000 < now - 3600_000) return;
    hours.push({ t: t * 1000, sky: skyFromWmo(h.weather_code[i] ?? 3), tempC, feelsC: windChill(tempC, wind), precipMm: h.precipitation[i] ?? 0, windKmh: wind, gustKmh: h.wind_gusts_10m[i] ?? null });
  });
  return { lat, lon, elevationM, source: 'open-meteo', fetchedAt: now, hours: hours.slice(0, HOURS) };
}

export function metNorwayUrl(lat: number, lon: number, elevationM: number | null) {
  return `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}${elevationM != null ? `&altitude=${Math.round(elevationM)}` : ''}`;
}
interface MetBody { properties?: { timeseries?: { time: string; data: { instant: { details: { air_temperature: number; wind_speed: number } }; next_1_hours?: { summary: { symbol_code: string }; details: { precipitation_amount?: number } } } }[] } }

export function parseMetNorway(body: MetBody, lat: number, lon: number, elevationM: number | null, now = Date.now()): Forecast {
  const hours: HourForecast[] = [];
  for (const s of body.properties?.timeseries ?? []) {
    const next = s.data.next_1_hours;
    if (!next) continue; // depois de ~60 h vêm blocos de 6 h, vagos demais para uma trilha
    const d = s.data.instant.details, wind = d.wind_speed * 3.6;
    hours.push({ t: Date.parse(s.time), sky: skyFromMet(next.summary.symbol_code), tempC: d.air_temperature, feelsC: windChill(d.air_temperature, wind), precipMm: next.details.precipitation_amount ?? 0, windKmh: wind, gustKmh: null });
  }
  if (!hours.length) throw new Error('Previsão vazia');
  return { lat, lon, elevationM, source: 'met-norway', fetchedAt: now, hours: hours.slice(0, HOURS) };
}
