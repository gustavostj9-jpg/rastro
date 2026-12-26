import { describe, expect, it } from 'vitest';
import { assessWeather, darknessRisk, newRisks, windChill, type WeatherRisk } from './assess';
import { parseMetNorway, parseOpenMeteo, skyFromMet, skyFromWmo } from './sources';
import { sunTimes } from './sun';
import type { Forecast, HourForecast } from './types';
import { readVigilance, type VigilanceRow } from './vigilance';

const H = 3600_000, T0 = Date.UTC(2026, 6, 10, 8);
const hour = (i: number, o: Partial<HourForecast> = {}): HourForecast => ({ t: T0 + i * H, sky: 'clear', tempC: 18, feelsC: 18, precipMm: 0, windKmh: 10, gustKmh: 20, ...o });
const forecast = (hours: HourForecast[]): Forecast => ({ lat: 42.5, lon: 2.4, elevationM: 2000, source: 'open-meteo', fetchedAt: T0, hours });
const ids = (r: WeatherRisk[]) => r.map((x) => `${x.id}:${x.level}`);

describe('sol', () => {
  // Perpignan, valores aproximados: 26/12 nasce 8h17 e se põe 17h20 (UTC+1); 21/06 nasce 6h11 e se põe 21h32 (UTC+2).
  it.each([[Date.UTC(2026, 11, 26, 12), 7 + 17 / 60, 16 + 20 / 60], [Date.UTC(2026, 5, 21, 12), 4 + 11 / 60, 19 + 32 / 60]])('bate com a tabela', (at, rise, set) => {
    const s = sunTimes(42.7, 2.89, at)!;
    const h = (t: number) => new Date(t).getUTCHours() + new Date(t).getUTCMinutes() / 60;
    expect(Math.abs(h(s.sunrise) - rise)).toBeLessThan(0.1);
    expect(Math.abs(h(s.sunset) - set)).toBeLessThan(0.1);
  });
  it('vale o dia certo de manhã cedo e à noite', () => {
    for (const hr of [5, 22]) expect(new Date(sunTimes(42.7, 2.89, Date.UTC(2026, 11, 26, hr))!.sunset).getUTCDate()).toBe(26);
  });
  it('avisa quando a volta passa do pôr do sol', () => {
    const at = Date.UTC(2026, 11, 26, 13);
    expect(darknessRisk(42.7, 2.89, at, at + 5 * H)?.level).toBe('danger');
    expect(darknessRisk(42.7, 2.89, at, at + 3 * H)?.level).toBe('caution');
    expect(darknessRisk(42.7, 2.89, at, at + H)).toBeNull();
    expect(darknessRisk(42.7, 2.89, Date.UTC(2026, 11, 26, 18), Date.UTC(2026, 11, 26, 19))?.title).toMatch(/escuro/);
  });
});

describe('riscos do tempo', () => {
  it('dia bom não gera aviso', () => expect(assessWeather(forecast(Array.from({ length: 8 }, (_, i) => hour(i))), T0, T0 + 6 * H)).toEqual([]));
  it('trovoada dentro da janela é perigo; depois dela, não', () => {
    const f = forecast([hour(0), hour(1), hour(5, { sky: 'storm', precipMm: 6 })]);
    expect(ids(assessWeather(f, T0, T0 + 6 * H))[0]).toBe('storm:danger');
    expect(ids(assessWeather(f, T0, T0 + 3 * H))).toEqual([]);
  });
  it('vento usa rajada; sem ela, estima', () => {
    expect(ids(assessWeather(forecast([hour(0, { gustKmh: 80 })]), T0, T0 + H))).toEqual(['wind:danger']);
    expect(ids(assessWeather(forecast([hour(0, { gustKmh: null, windKmh: 35 })]), T0, T0 + H))).toEqual(['wind:caution']);
  });
  it('frio com vento, calor e neve', () => {
    expect(windChill(-5, 40)).toBeLessThan(-13);
    expect(ids(assessWeather(forecast([hour(0, { tempC: -5, feelsC: windChill(-5, 40), sky: 'snow' })]), T0, T0 + H))).toEqual(['snow:danger', 'cold:caution']);
    expect(ids(assessWeather(forecast([hour(0, { tempC: 36 })]), T0, T0 + H))).toEqual(['heat:danger']);
  });
  it('mudança: avisa o que surgiu ou piorou, sem repetir', () => {
    const r = (id: WeatherRisk['id'], level: WeatherRisk['level'], at: number | null = null): WeatherRisk => ({ id, level, title: '', detail: '', at });
    expect(ids(newRisks([], [r('storm', 'danger')]))).toEqual(['storm:danger']);
    expect(newRisks([r('storm', 'danger', T0)], [r('storm', 'danger', T0 - H)])).toEqual([]);
    expect(newRisks([r('storm', 'danger', T0 + 5 * H)], [r('storm', 'danger', T0 + 2 * H)])).toHaveLength(1);
    expect(ids(newRisks([r('wind', 'caution')], [r('wind', 'danger')]))).toEqual(['wind:danger']);
    expect(newRisks([r('rain', 'danger')], [r('rain', 'caution')])).toEqual([]);
  });
});

describe('fontes', () => {
  it('traduz códigos', () => {
    expect([0, 3, 45, 61, 73, 86, 95].map(skyFromWmo)).toEqual(['clear', 'cloud', 'fog', 'rain', 'snow', 'snow', 'storm']);
    expect(['clearsky_night', 'partlycloudy_day', 'lightrainshowersandthunder_day', 'lightsnowshowers_day', 'heavyrain', 'fog'].map(skyFromMet)).toEqual(['clear', 'cloud', 'storm', 'snow', 'rain', 'fog']);
  });
  it('lê a resposta real da MET Norway', () => {
    const f = parseMetNorway({ properties: { timeseries: [
      { time: '2026-12-26T16:00:00Z', data: { instant: { details: { air_temperature: 0.7, wind_speed: 0.9 } }, next_1_hours: { summary: { symbol_code: 'clearsky_night' }, details: { precipitation_amount: 0 } } } },
      { time: '2026-12-29T06:00:00Z', data: { instant: { details: { air_temperature: -5.4, wind_speed: 1.1 } } } }] } }, 42.52, 2.46, 2700);
    expect(f.hours).toHaveLength(1);
    expect(f.hours[0]).toMatchObject({ sky: 'clear', gustKmh: null });
    expect(f.hours[0]!.windKmh).toBeCloseTo(3.24);
  });
  it('resposta vazia é falha, não céu limpo', () => {
    expect(() => parseOpenMeteo({}, 0, 0, null)).toThrow();
    expect(() => parseMetNorway({}, 0, 0, null)).toThrow();
  });
  it('boletim de vigilância velho é descartado, não vira “tudo verde”', () => {
    const row = (o: Partial<VigilanceRow>): VigilanceRow => ({ phenomenon: 'orages', color_id: 2, begin_time: '2026-12-17T17:00:00Z', end_time: '2026-12-17T23:00:00Z', product_datetime: '2026-12-17T15:30:00Z', ...o });
    const rows = [row({}), row({ phenomenon: 'vent', color_id: 1 })];
    expect(readVigilance(rows, '66', Date.UTC(2026, 11, 26, 17))).toBeNull();
    expect(readVigilance(rows, '66', Date.UTC(2026, 11, 17, 18))?.alerts).toMatchObject([{ phenomenon: 'Trovoadas', level: 'yellow' }]);
  });
});
