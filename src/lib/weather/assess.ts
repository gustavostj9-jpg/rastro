import { fmtTime } from '@/lib/geo/format';
import { sunTimes } from './sun';
import type { Forecast, HourForecast, Sky } from './types';

/** Previsão não é garantia: cada regra erra para o lado da cautela. */
export interface WeatherRisk {
  id: 'storm' | 'wind' | 'rain' | 'snow' | 'cold' | 'heat' | 'fog' | 'dark';
  level: 'caution' | 'danger';
  title: string;
  detail: string;
  at: number | null;
}

export const SKY_LABEL: Record<Sky, string> = { clear: 'Céu limpo', cloud: 'Nublado', fog: 'Neblina', rain: 'Chuva', snow: 'Neve', storm: 'Trovoada' };
export const STALE_FORECAST_MS = 12 * 3600_000;

/** Sensação térmica pelo vento (fórmula de Environment Canada, válida até 10 °C e acima de 4,8 km/h). */
export function windChill(tempC: number, windKmh: number): number {
  if (tempC > 10 || windKmh < 4.8) return tempC;
  const v = windKmh ** 0.16;
  return 13.12 + 0.6215 * tempC - 11.37 * v + 0.3965 * tempC * v;
}

const inWindow = (f: Forecast, from: number, to: number) => f.hours.filter((h) => h.t + 3600_000 > from && h.t <= to);

export function assessWeather(f: Forecast, from: number, to: number): WeatherRisk[] {
  const hours = inWindow(f, from, to);
  const risks: WeatherRisk[] = [];
  const first = (test: (h: HourForecast) => boolean) => hours.find(test) ?? null;
  const push = (id: WeatherRisk['id'], level: WeatherRisk['level'], title: string, detail: string, h: HourForecast | null) =>
    risks.push({ id, level, title, detail, at: h?.t ?? null });

  const storm = first((h) => h.sky === 'storm');
  if (storm) push('storm', 'danger', `Trovoada prevista às ${fmtTime(storm.t)}`, 'Esteja fora de cristas e cumes bem antes disso. O melhor é adiar.', storm);

  const wind = (h: HourForecast) => h.gustKmh ?? h.windKmh * 1.5;
  const gale = first((h) => wind(h) >= 70), windy = gale ?? first((h) => wind(h) >= 45);
  if (windy) push('wind', gale ? 'danger' : 'caution', `${gale ? 'Vento muito forte' : 'Vento forte'} às ${fmtTime(windy.t)}`,
    `${windy.gustKmh != null ? 'Rajadas' : 'Rajadas estimadas'} de ${Math.round(wind(windy))} km/h. ${gale ? 'Dá para perder o equilíbrio em trechos expostos.' : 'Evite cristas e trechos expostos.'}`, windy);

  const snow = first((h) => h.sky === 'snow');
  if (snow) push('snow', 'danger', `Neve prevista às ${fmtTime(snow.t)}`, 'Cobre a trilha e a sinalização. Este app não avalia risco de avalanche.', snow);

  const total = hours.reduce((s, h) => s + (h.sky === 'snow' ? 0 : h.precipMm), 0);
  const pour = first((h) => h.sky !== 'snow' && h.precipMm >= 8), wet = pour ?? (total >= 2 ? first((h) => h.precipMm >= 0.3) : null);
  if (wet && !snow) push('rain', pour || total >= 25 ? 'danger' : 'caution', `${pour || total >= 25 ? 'Chuva forte' : 'Chuva'} a partir das ${fmtTime(wet.t)}`,
    `${Math.round(total)} mm no período.${pour || total >= 25 ? ' Riachos sobem em minutos: evite cânions e travessias.' : ' Leve capa e atenção à pedra molhada.'}`, wet);

  const coldest = hours.reduce<HourForecast | null>((m, h) => (!m || h.feelsC < m.feelsC ? h : m), null);
  if (coldest && coldest.feelsC <= -5) push('cold', coldest.feelsC <= -15 ? 'danger' : 'caution', `Sensação de ${Math.round(coldest.feelsC)} °C`, 'Leve agasalho extra, gorro e luvas. Frio com vento acelera a hipotermia.', coldest);
  const hottest = hours.reduce<HourForecast | null>((m, h) => (!m || h.tempC > m.tempC ? h : m), null);
  if (hottest && hottest.tempC >= 30) push('heat', hottest.tempC >= 35 ? 'danger' : 'caution', `${Math.round(hottest.tempC)} °C às ${fmtTime(hottest.t)}`, 'Saia cedo, leve mais água e evite o meio do dia.', hottest);
  const fog = first((h) => h.sky === 'fog');
  if (fog) push('fog', 'caution', `Neblina às ${fmtTime(fog.t)}`, 'A sinalização some a poucos metros. Tenha o mapa offline pronto.', fog);
  return risks.sort((a, b) => Number(b.level === 'danger') - Number(a.level === 'danger'));
}

/** Vai anoitecer antes do fim? Funciona sem rede. */
export function darknessRisk(lat: number, lon: number, from: number, to: number): WeatherRisk | null {
  const sun = sunTimes(lat, lon, from);
  if (!sun) return null;
  if (from > sun.sunset || from < sun.sunrise - 3600_000)
    return to > sun.sunset || from < sun.sunrise ? { id: 'dark', level: 'danger', title: 'Já está escuro', detail: `O sol ${from > sun.sunset ? 'se pôs' : 'nasce'} às ${fmtTime(from > sun.sunset ? sun.sunset : sun.sunrise)}. Só siga com lanterna e caminho conhecido.`, at: null } : null;
  if (to > sun.sunset) return { id: 'dark', level: 'danger', title: 'Vai anoitecer antes do fim', detail: `O sol se põe às ${fmtTime(sun.sunset)} e a chegada estimada é ${fmtTime(to)}. Saia mais cedo, encurte ou leve lanterna.`, at: sun.sunset };
  if (to > sun.sunset - 3600_000) return { id: 'dark', level: 'caution', title: 'Chegada perto do anoitecer', detail: `O sol se põe às ${fmtTime(sun.sunset)}. Leve lanterna.`, at: sun.sunset };
  return null;
}

/**
 * Mudança do tempo: riscos que não existiam na previsão anterior ou ficaram graves.
 * Quem já foi avisado não é avisado de novo pelo mesmo motivo.
 */
export function newRisks(before: WeatherRisk[], after: WeatherRisk[]): WeatherRisk[] {
  return after.filter((r) => {
    const old = before.find((o) => o.id === r.id);
    if (!old) return true;
    if (r.level === 'danger' && old.level !== 'danger') return true;
    return r.level === 'danger' && r.at != null && old.at != null && old.at - r.at >= 2 * 3600_000;
  });
}
