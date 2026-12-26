import { create } from 'zustand';
import type { Trail } from '@/types';
import { raiseAlert } from '@/lib/navigation/alerts';
import { buildReturnPath } from '@/lib/navigation/backtrack';
import { averageSpeed } from '@/lib/activities/engine';
import { useSession } from '@/lib/session/store';
import { assessWeather, darknessRisk, newRisks, type WeatherRisk } from './assess';
import { refreshWeather, savedWeather, type TrailWeather } from './service';

type Place = Pick<Trail, 'id' | 'start' | 'elevation'>;
interface WeatherState {
  byTrail: Record<string, TrailWeather>;
  loading: string | null;
  failed: string | null;
  /** Riscos da atividade em andamento, da hora atual até a volta. */
  live: WeatherRisk[];
}
export const useWeather = create<WeatherState>()(() => ({ byTrail: {}, loading: null, failed: null, live: [] }));
const FRESH_MS = 45 * 60_000;

export async function loadWeather(place: Place, force = false) {
  const put = (w: TrailWeather) => useWeather.setState((s) => ({ byTrail: { ...s.byTrail, [place.id]: w } }));
  let known = useWeather.getState().byTrail[place.id] ?? (await savedWeather(place.id).catch(() => null));
  if (known) put(known);
  if (!navigator.onLine || (!force && known && Date.now() - known.forecast.fetchedAt < FRESH_MS)) return known;
  useWeather.setState({ loading: place.id, failed: null });
  try { known = await refreshWeather(place); put(known); }
  catch { useWeather.setState({ failed: place.id }); }
  finally { useWeather.setState({ loading: null }); }
  return known;
}

/** Tempo e luz do dia entre agora e o fim previsto. */
export function risksBetween(w: TrailWeather | null | undefined, lat: number, lon: number, from: number, to: number): WeatherRisk[] {
  const dark = darknessRisk(lat, lon, from, to);
  return [...(dark ? [dark] : []), ...(w ? assessWeather(w.forecast, from, to) : [])];
}

let warned: WeatherRisk[] = [];
let timer: ReturnType<typeof setInterval> | undefined;
let runningFor: string | null = null;

async function check(first: boolean) {
  const { activity, trail, fix, points, prefs, returnPath, guidance, trailProgressM } = useSession.getState();
  if (!activity || activity.status === 'finished' || !fix) return;
  const place: Place = trail ?? { id: 'aqui', start: [fix.lon, fix.lat], elevation: { gainM: null, lossM: null, minM: null, maxM: fix.altitude, profile: [], source: null } };
  const weather = await loadWeather(place);
  const now = Date.now();
  const speed = Math.max(0.4, averageSpeed(activity, now) ?? 0.8);
  // O mais demorado entre terminar a trilha e voltar pelo caminho feito.
  const left = returnPath ? guidance?.remainingM ?? returnPath.lengthM : Math.max(buildReturnPath(points).lengthM, trail ? trail.distanceM - trailProgressM : 0);
  const risks = risksBetween(weather, fix.lat, fix.lon, now, now + Math.max(3600_000, (left / speed) * 1000));
  useWeather.setState({ live: risks });
  const fresh = newRisks(warned, risks);
  if (!first && prefs.weatherAlerts && fresh[0]) void raiseAlert(fresh[0].title, fresh[0].detail, prefs.soundAlerts);
  // Guarda o pior já avisado de cada tipo, para não repetir se a previsão oscilar.
  warned = [...risks, ...warned.filter((w) => !risks.some((r) => r.id === w.id))];
}

/** Durante a atividade, reconfere a cada 10 minutos. Sem rede, usa a última previsão e o pôr do sol calculado aqui. */
export function startWeatherWatch() {
  useSession.subscribe((s) => {
    const id = s.activity && s.activity.status !== 'finished' ? s.activity.id : null;
    if (id === runningFor || (id && !s.fix)) return;
    runningFor = id;
    clearInterval(timer);
    warned = [];
    useWeather.setState({ live: [] });
    if (id) { void check(true); timer = setInterval(() => void check(false), 10 * 60_000); }
  });
  window.addEventListener('online', () => { if (runningFor) void check(false); });
}
