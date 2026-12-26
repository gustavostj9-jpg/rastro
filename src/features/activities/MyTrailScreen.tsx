'use client';
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Footprints, MapPinPlus, Pause, Play, Siren, Square, Trash2, Undo2 } from 'lucide-react';
import type { Activity } from '@/types';
import { GpsPill, GPS_ERROR_TEXT, turnOnGps } from '@/components/GpsPill';
import { Metric, Note } from '@/components/ui';
import { openModal, toast } from '@/components/ui-store';
import { MapFabs } from '@/features/navigation/MapScreen';
import { useHeading, useNow } from '@/hooks';
import { activeMs, averageSpeed } from '@/lib/activities/engine';
import { toGpx } from '@/lib/activities/gpx';
import { cardinal } from '@/lib/geo';
import { fmtClock, fmtDateTime, fmtDecimal, fmtDistance, fmtMeters, fmtSpeed, fmtTime } from '@/lib/geo/format';
import { gpsQuality, GNSS_CAVEAT } from '@/lib/gps/quality';
import { buildReturnPath } from '@/lib/navigation/backtrack';
import { deleteActivity, getPoints, listActivities } from '@/lib/offline/activityStore';
import { listRegions } from '@/lib/offline/regions';
import { go } from '@/lib/router';
import { pause, resume, startActivity, stopReturn } from '@/lib/session/recorder';
import { useSession } from '@/lib/session/store';
import { ProfileTabs } from '@/components/ProfileTabs';
import { deleteFromCloud, useAccount } from '@/lib/account/store';
import { useWeather } from '@/lib/weather/store';

export function MyTrailScreen() {
  const active = useSession((s) => !!s.activity);
  return active ? <Live /> : <History />;
}

function Arrow({ to, label }: { to: number; label: string }) {
  const heading = useHeading();
  // Sem bússola nem movimento, a seta vale em relação ao norte do mapa.
  return (
    <svg className="arrow" viewBox="0 0 84 84" role="img" aria-label={label} style={{ transform: `rotate(${to - (heading ?? 0)}deg)` }}>
      <path d="M42 8L68 72 42 58 16 72z" fill="#ffd21f" />
    </svg>
  );
}

function Guidance() {
  const { route, guidance, returnPath, prefs, fix } = useSession();
  const heading = useHeading();
  const relative = heading == null ? ' (seta com o norte para cima)' : '';
  if (fix && fix.accuracy > 100) return null;
  if (guidance?.arrived) return <div className="note" style={{ background: 'var(--ok-bg)' }} role="status"><div><b>Você voltou ao início</b>Confira o local ao redor e finalize a atividade.</div></div>;
  if (route?.memory.state === 'off') {
    const dir = cardinal(route.bearing);
    return (
      <div className="guide off" role="alert">
        <Arrow to={route.bearing} label={`Volte na direção ${dir}`} />
        <div><p className="sign">Fora {returnPath ? 'do caminho' : 'da trilha'}</p>A {fmtMeters(route.distanceM)}. Volte para {dir}{relative}.</div>
      </div>
    );
  }
  if (guidance) {
    const dir = cardinal(guidance.bearing);
    return (
      <>
        <div className="guide" role="status">
          <Arrow to={guidance.bearing} label={`Siga para ${dir}`} />
          <div><p className="sign">Siga para {dir}</p>{fmtDistance(guidance.remainingM)} até o início{relative}</div>
        </div>
        {guidance.inGap && <Note title="Trecho sem registro">Aqui o app não sabe por onde você passou. Olhe o terreno antes de seguir a linha tracejada.</Note>}
      </>
    );
  }
  if (route && route.memory.state === 'approach' && route.distanceM > prefs.tolerance)
    return <Note tone="plain" icon={<Footprints size={22} aria-hidden />}>A trilha começa a {fmtDistance(route.distanceM)}, para {cardinal(route.bearing)}. O alerta de rota liga quando você chegar nela.</Note>;
  return null;
}

function Live() {
  const { activity, trail, points, fix, gpsError, trailProgressM, returnPath, guidance, recovered } = useSession();
  const live = useWeather((s) => s.live);
  const now = useNow(1000);
  const [more, setMore] = useState(false);
  const back = useMemo(() => (returnPath ? null : buildReturnPath(points).lengthM), [points, returnPath]);
  if (!activity) return null;
  const paused = activity.status === 'paused';
  const avg = averageSpeed(activity, now);
  const age = fix ? now - fix.timestamp : 0;
  const quality = gpsQuality(fix?.accuracy, age);

  const remaining = returnPath ? guidance?.remainingM ?? returnPath.lengthM : trail ? Math.max(0, trail.distanceM - trailProgressM) : null;
  const home = returnPath ? remaining : back;
  // Ritmo próprio quando já há amostra; antes disso, 3 km/h.
  const pace = avg && activity.distanceM > 300 ? Math.max(0.4, avg) : 3 / 3.6;
  const eta = home != null && home > 20 ? now + (home / pace) * 1000 : null;

  return (
    <>
      <div className="top">
        <GpsPill />
        <button className="icon-btn" onClick={() => openModal('emergency')} aria-label="Emergência" style={{ background: '#b81422', color: '#fff', width: 'auto', padding: '0 14px', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}><Siren size={24} aria-hidden />SOS</button>
      </div>
      {!more && <MapFabs marker={false} />}
      <section className={`sheet ${more ? 'tall' : ''}`} aria-label="Atividade em andamento">
        <div className="sheet-head">
          <div><h2>{returnPath ? 'Voltando ao início' : activity.name}</h2>{paused && <p style={{ color: 'var(--track)', fontWeight: 700 }}>Em pausa: nada está sendo gravado</p>}</div>
          <button className="ghost" onClick={() => setMore(!more)} aria-expanded={more} aria-label={more ? 'Menos dados' : 'Mais dados'}>{more ? <ChevronDown size={28} /> : <ChevronUp size={28} />}</button>
        </div>
        <div className="lead">
          <Guidance />
          {live[0] && <Note tone={live[0].level === 'danger' ? 'danger' : 'warn'} title={live[0].title}>{more ? live[0].detail : null}</Note>}
          {gpsError && gpsError !== 'timeout' && <Note tone="danger" title="Sem GPS" action={<button className="link" onClick={turnOnGps}>Tentar</button>}>{GPS_ERROR_TEXT[gpsError]}</Note>}
          {!gpsError && quality === 'poor' && <Note title={`GPS impreciso: ±${Math.round(fix!.accuracy)} m`}>A posição pode estar errada. Confie no terreno e na sinalização.</Note>}
          {!gpsError && fix && quality === 'none' && <Note title={`Sem sinal há ${Math.round(age / 1000)} s`}>O ponto no mapa é a última posição conhecida.</Note>}
        </div>
        <div className="sheet-body">
          <dl className="metrics">
            <Metric label="Tempo">{fmtClock(activeMs(activity, now))}</Metric>
            <Metric label="Distância">{fmtDistance(activity.distanceM)}</Metric>
            {more && <>
              <Metric minor label="Velocidade">{fmtSpeed(paused || quality === 'none' ? null : fix?.speed)}</Metric>
              <Metric minor label="Velocidade média">{fmtSpeed(avg)}</Metric>
              <Metric minor label="Altitude">{fmtMeters(fix?.altitude)}</Metric>
              <Metric minor label="Subida / descida">{fmtMeters(activity.gainM)} / {fmtMeters(activity.lossM)}</Metric>
              <Metric minor label={returnPath ? 'Até o início' : 'Falta na trilha'}>{fmtDistance(remaining)}</Metric>
              <Metric minor label="Volta ao início, se sair agora">{eta ? `~${fmtTime(eta)}` : '—'}</Metric>
              <Metric minor label="Começou às">{fmtTime(activity.startedAt)}</Metric>
              <Metric minor label="Precisão do GPS">{fix ? `±${Math.round(fix.accuracy)} m` : '—'}</Metric>
              <Metric minor wide label="Coordenadas">{fix ? fmtDecimal(fix.lat, fix.lon) : '—'}</Metric>
            </>}
          </dl>
          {recovered && !paused && points.length > 0 && now - activity.updatedAt < 600_000 && <Note tone="plain" icon={<Undo2 size={22} aria-hidden />}>Atividade recuperada. O tempo com o app fechado pode ter ficado sem registro.</Note>}
          {returnPath
            ? <button className="btn alt" onClick={stopReturn}>Parar a volta guiada</button>
            : <button className="btn big" onClick={() => openModal('return')}><Undo2 size={28} aria-hidden />Voltar ao início</button>}
          <div className="btns">
            {paused ? <button className="btn" onClick={resume}><Play size={21} aria-hidden />Continuar</button> : <button className="btn alt" onClick={pause}><Pause size={21} aria-hidden />Pausar</button>}
            <button className="btn alt" onClick={() => openModal('marker')}><MapPinPlus size={21} aria-hidden />Marcar</button>
          </div>
          <button className="btn alt" onClick={() => openModal('finish')}><Square size={19} aria-hidden />Finalizar</button>
          {more && <p className="small muted">Mantenha o app aberto e a tela ligada. {GNSS_CAVEAT} Altitude e desnível pelo GPS são aproximados.</p>}
        </div>
      </section>
    </>
  );
}

function History() {
  const [list, setList] = useState<Activity[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const user = useAccount((s) => s.user);
  const backup = useSession((s) => s.prefs.cloudBackup);
  const load = () => listActivities().then((l) => setList(l.filter((a) => a.status === 'finished'))).catch(() => setList([]));
  useEffect(() => { void load(); }, []);

  const free = async () => {
    const regions = await listRegions().catch(() => []);
    if (!(await startActivity(null, regions.map((r) => r.id)))) toast('Não foi possível iniciar.');
  };
  const exportGpx = async (a: Activity) => {
    const url = URL.createObjectURL(new Blob([toGpx(a, await getPoints(a.id))], { type: 'application/gpx+xml' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `rastro-${new Date(a.startedAt).toISOString().slice(0, 10)}.gpx` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <div className="page">
      <h1>Minha Trilha</h1>
      <ProfileTabs current="minha-trilha" />
      <div className="block">
        <h2>Nenhuma atividade em andamento</h2>
        <button className="btn" onClick={() => go('')}>Escolher uma trilha</button>
        <button className="btn alt" onClick={() => void free()}><Footprints size={21} aria-hidden />Gravar caminhada livre</button>
        <p className="small muted">Na caminhada livre não há alerta de rota, mas você pode voltar pelo caminho percorrido.</p>
      </div>
      <div className="block">
        <h2>Caminhadas salvas</h2>
        {list?.length === 0 && <p className="muted">As caminhadas finalizadas aparecem aqui, guardadas no aparelho.</p>}
        <ul className="rows">
          {list?.map((a) => (
            <li key={a.id}>
              <h3>{a.name}</h3>
              <p className="facts num"><span>{fmtDistance(a.distanceM)}</span><span>{fmtClock(activeMs(a, a.endedAt ?? 0))}</span><span>↑ {fmtMeters(a.gainM)}</span></p>
              <p className="muted small">{fmtDateTime(a.startedAt)}{a.syncedAt ? ', sincronizada' : ', só neste aparelho'}</p>
              {asking === a.id
                ? <div className="btns" style={{ marginTop: 10 }}><button className="btn stop" onClick={() => void deleteActivity(a.id).then(() => { if (a.syncedAt && user) void deleteFromCloud(a.id).catch(() => toast('Apagada aqui, mas ainda está na nuvem.')); return load(); })}>Apagar</button><button className="btn alt" onClick={() => setAsking(null)}>Manter</button></div>
                : <div className="btns" style={{ marginTop: 10 }}><button className="btn alt" onClick={() => void exportGpx(a)}><Download size={20} aria-hidden />GPX</button><button className="btn alt" onClick={() => setAsking(a.id)}><Trash2 size={20} aria-hidden />Apagar</button></div>}
            </li>
          ))}
        </ul>
        {!backup && !!list?.length && <p className="small muted">Guardadas só neste aparelho. Ligue a cópia na aba Conta ou exporte o GPX.</p>}
      </div>
    </div>
  );
}
