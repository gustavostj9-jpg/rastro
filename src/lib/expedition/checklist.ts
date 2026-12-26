import type { GpsFix, OfflineRegion, Trail } from '@/types';
import { inBBox, toLatLon } from '@/lib/geo';
import { fmtAge, fmtBytes } from '@/lib/geo/format';
import { STALE_FORECAST_MS, type WeatherRisk } from '@/lib/weather/assess';
import { gpsQuality, POOR_ACCURACY_M } from '@/lib/gps/quality';

export type CheckStatus = 'ok' | 'warn' | 'fail' | 'pending';
export interface CheckItem {
  id: 'app' | 'gps' | 'accuracy' | 'map' | 'route' | 'guide' | 'battery' | 'data' | 'storage' | 'weather';
  label: string;
  status: CheckStatus;
  detail: string;
  critical: boolean;
}
export interface ChecklistFacts {
  now: number;
  appCached: boolean | null;
  gpsError: string | null;
  fix: GpsFix | null;
  trail: Trail | null;
  trailSaved: boolean;
  region: OfflineRegion | null;
  guideSaved: boolean;
  /** 0–1. undefined = o navegador não informa (iPhone, Firefox). */
  battery: number | undefined;
  charging: boolean;
  freeBytes: number | null;
  /** null = nenhuma previsão salva. */
  weather: { risks: WeatherRisk[]; fetchedAt: number } | null;
}
export interface ChecklistResult { items: CheckItem[]; ready: boolean; pending: boolean; demo: boolean }

const MIN_FREE = 50 * 1024 * 1024;
const MIN_BATTERY = 0.3;
const CRITICAL_BATTERY = 0.15;
const OLD_DATA_DAYS = 30;

/** A região serve se está completa, tem detalhe suficiente e cobre a trilha inteira. */
export function regionCovers(region: OfflineRegion, trail: Trail): boolean {
  if (region.status !== 'ready' || region.maxZoom < 14) return false;
  return region.trailIds.includes(trail.id)
    || (region.kind === 'area' && trail.geometry.coordinates.flat().every((p) => inBBox(toLatLon(p), region.bbox)));
}

export function evaluateChecklist(f: ChecklistFacts): ChecklistResult {
  const items: CheckItem[] = [];
  const add = (id: CheckItem['id'], label: string, critical: boolean, status: CheckStatus, detail: string) =>
    items.push({ id, label, critical, status, detail });

  add('app', 'App salvo no aparelho', true,
    f.appCached == null ? 'pending' : f.appCached ? 'ok' : 'fail',
    f.appCached ? 'Abre sem internet' : 'Mantenha a internet ligada até terminar de salvar');

  const quality = gpsQuality(f.fix?.accuracy, f.fix ? f.now - f.fix.timestamp : 0);
  const gotFix = quality !== 'none';
  add('gps', 'GPS', true, f.gpsError ? 'fail' : gotFix ? 'ok' : 'pending', f.gpsError ?? (gotFix ? 'Recebendo posição' : 'Procurando sinal'));
  add('accuracy', 'Precisão', true, !gotFix ? (f.gpsError ? 'fail' : 'pending') : quality === 'poor' ? 'fail' : 'ok',
    !gotFix ? 'Sem leitura ainda' : quality === 'poor'
      ? `±${Math.round(f.fix!.accuracy)} m. Vá para um lugar aberto (precisa de ${POOR_ACCURACY_M} m ou menos)`
      : `±${Math.round(f.fix!.accuracy)} m`);

  const covers = !!(f.trail && f.region && regionCovers(f.region, f.trail));
  add('map', 'Mapa offline', true, covers ? 'ok' : 'fail',
    covers ? `Conferido, ${fmtBytes(f.region!.bytes)}` : f.region ? 'Download incompleto ou com falhas' : 'Não baixado');
  add('route', 'Rota', true, f.trailSaved ? 'ok' : 'fail', f.trailSaved ? 'Salva no aparelho' : 'Não salva');
  add('guide', 'Guia de emergência', true, f.guideSaved ? 'ok' : 'fail', f.guideSaved ? 'Salvo no aparelho' : 'Não salvo');

  if (f.battery === undefined) add('battery', 'Bateria', false, 'warn', 'Este navegador não informa. Confira você mesmo');
  else {
    const pct = `${Math.round(f.battery * 100)}%`;
    const low = f.battery < CRITICAL_BATTERY && !f.charging;
    add('battery', `Bateria ${pct}`, low, low ? 'fail' : f.battery < MIN_BATTERY ? 'warn' : 'ok',
      f.battery < MIN_BATTERY ? 'Pouca para gravar com GPS. Carregue ou leve bateria externa' : 'Suficiente para começar');
  }

  if (!f.trail) add('data', 'Dados da trilha', true, 'fail', 'Nenhuma trilha escolhida');
  else if (f.trail.status === 'closed') add('data', 'Trilha fechada', true, 'fail', 'A fonte informa que esta trilha está fechada');
  else {
    const checked = new Date(f.trail.lastChecked).getTime();
    const old = f.now - checked > OLD_DATA_DAYS * 86_400_000;
    const status: CheckStatus = old || f.trail.status !== 'open' ? 'warn' : 'ok';
    const extra = f.trail.status === 'partially_closed' ? '. Há trecho fechado, veja os avisos'
      : f.trail.status === 'unknown' ? '. A fonte não confirma se está aberta' : '';
    add('data', `Dados conferidos ${fmtAge(checked, f.now)}`, false, status, old ? `Podem estar desatualizados${extra}` : `Fonte: ${f.trail.source.label}${extra}`);
  }

  const worst = f.weather?.risks[0];
  const staleWeather = f.weather && f.now - f.weather.fetchedAt > STALE_FORECAST_MS;
  // Aviso, não bloqueio: a decisão é da pessoa. Mas nunca aparece como “certo” sem previsão recente.
  add('weather', worst ? worst.title : 'Tempo', false, !f.weather || worst || staleWeather ? 'warn' : 'ok',
    worst ? worst.detail : !f.weather ? 'Sem previsão. Consulte a Météo-France antes de sair' : staleWeather ? 'Previsão antiga. Atualize com internet' : 'Nada preocupante na previsão até o fim da trilha');

  add('storage', 'Espaço livre', true, f.freeBytes == null ? 'warn' : f.freeBytes < MIN_FREE ? 'fail' : 'ok',
    f.freeBytes == null ? 'Este navegador não informa' : f.freeBytes < MIN_FREE ? 'Pouco espaço para gravar o trajeto' : `${fmtBytes(f.freeBytes)} para o app`);

  return {
    items,
    pending: items.some((i) => i.critical && i.status === 'pending'),
    ready: items.every((i) => !i.critical || i.status === 'ok' || i.status === 'warn'),
    demo: f.trail?.source.kind === 'demo',
  };
}
