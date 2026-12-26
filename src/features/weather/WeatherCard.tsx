'use client';
import { useEffect } from 'react';
import { Cloud, CloudFog, CloudLightning, CloudRain, RefreshCw, Snowflake, Sun } from 'lucide-react';
import type { Trail } from '@/types';
import { Note } from '@/components/ui';
import { useNow, useOnline } from '@/hooks';
import { fmtDateTime, fmtTime } from '@/lib/geo/format';
import { SKY_LABEL, STALE_FORECAST_MS, type WeatherRisk } from '@/lib/weather/assess';
import { loadWeather, risksBetween, useWeather } from '@/lib/weather/store';
import { sunTimes } from '@/lib/weather/sun';
import type { Sky } from '@/lib/weather/types';

const ICON: Record<Sky, typeof Sun> = { clear: Sun, cloud: Cloud, fog: CloudFog, rain: CloudRain, snow: Snowflake, storm: CloudLightning };
const SOURCE = { 'open-meteo': ['Open-Meteo', 'https://open-meteo.com/'], 'met-norway': ['MET Norway', 'https://www.met.no/'] } as const;
const LEVEL = { yellow: 'amarela', orange: 'laranja', red: 'vermelha' } as const;

export const RiskNotes = ({ risks }: { risks: WeatherRisk[] }) => <>{risks.map((r) => <Note key={r.id} tone={r.level === 'danger' ? 'danger' : 'warn'} title={r.title}>{r.detail}</Note>)}</>;

/** Riscos para quem sai agora e leva o tempo estimado da trilha. */
export function useTrailRisks(trail: Trail | null, pace = 1): { risks: WeatherRisk[]; fetchedAt: number | null } {
  const now = useNow(60_000);
  const w = useWeather((s) => (trail ? s.byTrail[trail.id] : undefined));
  useEffect(() => { if (trail) void loadWeather(trail); }, [trail]);
  if (!trail) return { risks: [], fetchedAt: null };
  return { risks: risksBetween(w, trail.start[1], trail.start[0], now, now + trail.durationMin * pace * 60_000), fetchedAt: w?.forecast.fetchedAt ?? null };
}

export function WeatherCard({ trail, risks }: { trail: Trail; risks: WeatherRisk[] }) {
  const now = useNow(60_000);
  const online = useOnline();
  const w = useWeather((s) => s.byTrail[trail.id]);
  const loading = useWeather((s) => s.loading === trail.id);
  const failed = useWeather((s) => s.failed === trail.id);
  const sun = sunTimes(trail.start[1], trail.start[0], now);
  const hours = w?.forecast.hours.filter((h) => h.t > now - 3600_000).slice(0, 14) ?? [];
  const old = w && now - w.forecast.fetchedAt > STALE_FORECAST_MS;
  return (
    <section className="stack" aria-label="Tempo">
      <div className="row"><h3 className="fill">Tempo{trail.elevation.maxM != null && ` a ${Math.round(trail.elevation.maxM)} m`}</h3>
        <button className="ghost" disabled={!online || loading} onClick={() => void loadWeather(trail, true)} aria-label="Atualizar previsão"><RefreshCw size={21} className={loading ? 'spin' : ''} /></button></div>
      {w?.vigilance?.alerts.map((a) => <Note key={a.phenomenon + a.from} tone={a.level === 'yellow' ? 'warn' : 'danger'} title={`Vigilância ${LEVEL[a.level]}: ${a.phenomenon}`}>Météo-France, departamento {w.vigilance!.department}, até {fmtDateTime(a.to)}.</Note>)}
      <RiskNotes risks={risks} />
      {hours.length > 0 && (
        <ul className="hours" tabIndex={0} aria-label="Próximas horas">{hours.map((h) => {
          const Icon = ICON[h.sky];
          return <li key={h.t} className={h.sky === 'storm' ? 'bad' : ''}><span>{new Date(h.t).getHours()}h</span><Icon size={25} aria-label={SKY_LABEL[h.sky]} /><b>{Math.round(h.tempC)}°</b><span>{h.precipMm >= 0.1 ? `${h.precipMm.toFixed(1).replace('.', ',')} mm` : ''}</span><span>{Math.round(h.gustKmh ?? h.windKmh)} km/h</span></li>;
        })}</ul>
      )}
      {!w && !loading && <p className="muted">{failed || !online ? 'Sem previsão agora. Consulte a Météo-France antes de sair.' : 'Carregando previsão.'}</p>}
      <p className="small muted">
        {sun && `Sol das ${fmtTime(sun.sunrise)} às ${fmtTime(sun.sunset)}. `}
        {w && <>{old ? <b>Previsão antiga, de {fmtDateTime(w.forecast.fetchedAt)}. </b> : `Previsão de ${fmtDateTime(w.forecast.fetchedAt)}. `}Vento em {w.forecast.source === 'open-meteo' ? 'rajadas' : 'média, sem rajadas'}. <a href={SOURCE[w.forecast.source][1]} target="_blank" rel="noreferrer">{SOURCE[w.forecast.source][0]}</a>. </>}
        <a href="https://vigilance.meteofrance.fr/" target="_blank" rel="noreferrer">Vigilância oficial</a>
      </p>
    </section>
  );
}
