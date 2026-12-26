'use client';
import { useState } from 'react';
import { Car, Copy, Droplet, Flag, House, MapPin, Phone, Share2, Tent, Trash2, TriangleAlert, Users } from 'lucide-react';
import type { MarkerKind, PoiKind, Tolerance } from '@/types';
import { useNow } from '@/hooks';
import { emergencyNumbers, frenchScript } from '@/features/safety/emergency';
import { DISCLAIMER } from '@/features/survival/content';
import { fmtAge, fmtDateTime, fmtDecimal, fmtDistance, fmtDms, fmtMeters } from '@/lib/geo/format';
import { distance, toLatLon } from '@/lib/geo';
import { GNSS_CAVEAT, STALE_FIX_MS } from '@/lib/gps/quality';
import { poiGlyph } from '@/lib/maps/icons';
import { addMarker, finish, removeMarker, setPreferences, startReturn } from '@/lib/session/recorder';
import { useSession } from '@/lib/session/store';
import { useTrails, activeFilters, NO_FILTERS, type Filters } from '@/features/trails/store';
import { DIFFICULTY_LABEL, SHAPE_LABEL, TERRAIN_LABEL } from '@/lib/geo/format';
import { go } from '@/lib/router';
import { buildReturnPath } from '@/lib/navigation/backtrack';
import { closeModal, mapCenter, openModal, toast, useUi } from './ui-store';
import { Dialog, Note, Options } from './ui';
import { turnOnGps } from './GpsPill';
import { ReportDialog } from '@/features/community/ReportDialog';

export const MARKER_LABEL: Record<MarkerKind, string> = {
  car: 'Carro', camp: 'Acampamento', water: 'Fonte de água', danger: 'Perigo', shelter: 'Abrigo', meeting: 'Ponto de encontro', other: 'Outro',
};
const MARKER_ICON: Record<MarkerKind, typeof Car> = { car: Car, camp: Tent, water: Droplet, danger: TriangleAlert, shelter: House, meeting: Users, other: MapPin };

export function Modals() {
  const modal = useUi((s) => s.modal);
  if (!modal) return null;
  if (typeof modal === 'object') {
    if ('report' in modal) return <ReportDialog trailId={modal.report} name={modal.name} />;
    // eslint-disable-next-line @next/next/no-img-element
    if ('photo' in modal) return <Dialog title="Foto" onClose={closeModal}><img src={`/api/photos/${modal.photo}`} alt="Foto enviada por quem passou pela trilha" style={{ width: '100%', borderRadius: 10 }} /></Dialog>;
    return 'poi' in modal ? <PoiInfo id={modal.poi} /> : <MarkerInfo id={modal.marker} />;
  }
  switch (modal) {
    case 'emergency': return <Emergency />;
    case 'settings': return <Settings />;
    case 'filters': return <FiltersDialog />;
    case 'marker': return <NewMarker />;
    case 'legend': return <Legend />;
    case 'return': return <ReturnDialog />;
    case 'finish': return <FinishDialog />;
  }
}

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch { toast('Não foi possível copiar. Leia as coordenadas na tela.'); }
}

function Emergency() {
  const fix = useSession((s) => s.fix);
  const now = useNow(5000);
  const text = fix ? fmtDecimal(fix.lat, fix.lon) : null;
  const old = !!fix && now - fix.timestamp > STALE_FIX_MS;
  const sms = `Au secours, randonnee. GPS: ${text ?? 'inconnu'}`;
  return (
    <Dialog title="Emergência" onClose={closeModal}>
      <div className="calls">
        {emergencyNumbers('FR').map((n) => (
          <a key={n.number} className={`call ${n.sms ? 'sms' : ''}`} href={n.sms ? `sms:${n.number}?&body=${encodeURIComponent(sms)}` : `tel:${n.number}`}>
            <span className="sign">{n.number}</span>{n.label}<br /><span className="small">{n.detail}</span>
          </a>
        ))}
      </div>
      <p className="small">Precisa de rede celular, não de internet. Sem sinal, tente assim mesmo o 112: ele pode usar a rede de outra operadora. Depois suba um pouco ou vá para um lugar aberto, se for seguro.</p>
      {fix && text ? (
        <div className="stack">
          <div>
            <p className="muted">{old ? `Última posição conhecida, ${Math.round((now - fix.timestamp) / 60000)} min atrás` : 'Sua posição agora'} (±{Math.round(fix.accuracy)} m)</p>
            <p className="coords">{text}</p>
            <p className="num">{fmtDms(fix.lat, fix.lon)}{fix.altitude != null && `, altitude ~${fmtMeters(fix.altitude)}`}</p>
          </div>
          <div className="btns">
            <button className="btn alt" onClick={() => void copy(text)}><Copy size={20} aria-hidden />Copiar</button>
            <button className="btn alt" onClick={() => {
              const share = { title: 'Minha posição', text: `Preciso de ajuda. Estou em ${text} (±${Math.round(fix.accuracy)} m), ${fmtDateTime(fix.timestamp)}.` };
              if (navigator.share) void navigator.share(share).catch(() => undefined); else void copy(share.text);
            }}><Share2 size={20} aria-hidden />Enviar</button>
          </div>
        </div>
      ) : <Note title="Posição desconhecida" action={<button className="link" onClick={turnOnGps}>Ativar GPS</button>}>Descreva de onde saiu, por onde passou e o que vê ao redor.</Note>}
      <div className="note plain"><Phone size={22} aria-hidden /><div><b>Para ler em francês</b><span lang="fr">{frenchScript(text)}</span></div></div>
      <button className="btn alt" onClick={() => { closeModal(); go('sobrevivencia', 'signals'); }}><Flag size={20} aria-hidden />Como ser visto pelo resgate</button>
      <p className="small muted">{DISCLAIMER}</p>
    </Dialog>
  );
}

function Settings() {
  const prefs = useSession((s) => s.prefs);
  return (
    <Dialog title="Ajustes" onClose={closeModal}>
      <Options legend="Avisar quando eu me afastar da trilha" value={[prefs.tolerance]} options={[[25, '25 m'], [50, '50 m'], [100, '100 m']] as [Tolerance, string][]} onChange={(tolerance) => setPreferences({ tolerance })} />
      <p className="small muted">25 m dá mais alarmes falsos em cânion ou mata fechada.</p>
      <Options legend="Som do alerta" value={[prefs.soundAlerts ? 1 : 0]} options={[[1, 'Ligado'], [0, 'Desligado']]} onChange={(v) => setPreferences({ soundAlerts: v === 1 })} />
      <Options legend="Avisar se o tempo mudar durante a trilha" value={[prefs.weatherAlerts ? 1 : 0]} options={[[1, 'Ligado'], [0, 'Desligado']]} onChange={(v) => setPreferences({ weatherAlerts: v === 1 })} />
      <Options legend="Aparência" value={[prefs.theme]} options={[['auto', 'Automática'], ['light', 'Clara'], ['dark', 'Escura']] as const} onChange={(theme) => setPreferences({ theme })} />
      <button className="btn alt" onClick={() => { closeModal(); go('conta'); }}>Conta e preferências de trilha</button>
      <p className="small muted">{DISCLAIMER} {GNSS_CAVEAT}</p>
    </Dialog>
  );
}

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
function FiltersDialog() {
  const f = useTrails((s) => s.filters);
  const patch = (p: Partial<Filters>) => useTrails.setState({ filters: { ...f, ...p } });
  const limit = (key: 'maxDistanceKm' | 'maxDurationH' | 'maxGainM', legend: string, opts: [number, string][]) => (
    <Options legend={legend} value={[f[key] ?? 0]} options={[[0, 'Qualquer'], ...opts]} onChange={(v) => patch({ [key]: v || null })} />
  );
  return (
    <Dialog title="Filtrar trilhas" onClose={closeModal}>
      <Options legend="Fonte" value={[f.officialOnly ? 1 : 0]} options={[[0, 'Todas'], [1, 'Só oficiais']]} onChange={(v) => patch({ officialOnly: v === 1 })} />
      {limit('maxDistanceKm', 'Distância', [[5, 'até 5 km'], [10, 'até 10 km'], [20, 'até 20 km']])}
      <Options legend="Dificuldade" value={f.difficulty} options={(['easy', 'moderate', 'hard', 'expert'] as const).map((d) => [d, DIFFICULTY_LABEL[d]])} onChange={(d) => patch({ difficulty: toggle(f.difficulty, d) })} />
      {limit('maxDurationH', 'Duração', [[2, 'até 2 h'], [4, 'até 4 h'], [7, 'até 7 h']])}
      {limit('maxGainM', 'Desnível de subida', [[200, 'até 200 m'], [500, 'até 500 m'], [1000, 'até 1000 m']])}
      <Options legend="Terreno" value={f.terrain} options={(['forest', 'mountain', 'rock', 'canyon', 'coast', 'mixed'] as const).map((d) => [d, TERRAIN_LABEL[d]])} onChange={(d) => patch({ terrain: toggle(f.terrain, d) })} />
      <Options legend="Formato" value={f.shape} options={(['loop', 'out_and_back', 'one_way', 'branched'] as const).map((d) => [d, SHAPE_LABEL[d]])} onChange={(d) => patch({ shape: toggle(f.shape, d) })} />
      <div className="btns">
        <button className="btn alt" disabled={!activeFilters(f)} onClick={() => useTrails.setState({ filters: NO_FILTERS })}>Limpar</button>
        <button className="btn" onClick={closeModal}>Ver trilhas</button>
      </div>
    </Dialog>
  );
}

function NewMarker() {
  const fix = useSession((s) => s.fix);
  const [openedAt] = useState(() => Date.now());
  const fresh = fix && openedAt - fix.timestamp < STALE_FIX_MS;
  const [where, setWhere] = useState<'gps' | 'map'>(fresh ? 'gps' : 'map');
  const [note, setNote] = useState('');
  const [kind, setKind] = useState<MarkerKind>('car');
  const save = async () => {
    const c = mapCenter();
    const at = where === 'gps' && fix ? { lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy } : c && { ...c, accuracy: null };
    if (!at) return;
    try { await addMarker(kind, note, at); closeModal(); toast(`${MARKER_LABEL[kind]}: ponto salvo no aparelho`); }
    catch { toast('Não foi possível salvar o ponto.'); }
  };
  return (
    <Dialog title="Marcar ponto" onClose={closeModal}>
      <Options legend="O que há aqui" value={[kind]} onChange={setKind} options={(Object.keys(MARKER_LABEL) as MarkerKind[]).map((k) => {
        const Icon = MARKER_ICON[k];
        return [k, <><Icon key="i" size={20} aria-hidden />{MARKER_LABEL[k]}</>] as const;
      })} />
      <Options legend="Onde" value={[where]} onChange={setWhere} options={[...(fix ? [['gps', `Onde estou (±${Math.round(fix.accuracy)}\u00a0m)`] as const] : []), ['map', 'Centro do mapa'] as const]} />
      <label><b>Nota</b><textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <button className="btn" onClick={() => void save()}>Salvar ponto</button>
    </Dialog>
  );
}

function Away({ lat, lon }: { lat: number; lon: number }) {
  const fix = useSession((s) => s.fix);
  return <p className="num">{fmtDecimal(lat, lon)}{fix && `, a ${fmtDistance(distance(fix, { lat, lon }))} em linha reta`}</p>;
}
function MarkerInfo({ id }: { id: string }) {
  const m = useSession((s) => s.markers.find((x) => x.id === id));
  if (!m) return null;
  return (
    <Dialog title={MARKER_LABEL[m.kind]} onClose={closeModal}>
      {m.note && <p>{m.note}</p>}
      <Away lat={m.lat} lon={m.lon} />
      <p className="muted">Marcado em {fmtDateTime(m.createdAt)}</p>
      <button className="btn alt" onClick={() => { void removeMarker(m.id); closeModal(); }}><Trash2 size={20} aria-hidden />Apagar ponto</button>
    </Dialog>
  );
}
function PoiInfo({ id }: { id: string }) {
  const p = useTrails((s) => s.pois.find((x) => x.id === id));
  if (!p) return null;
  const at = toLatLon(p.position);
  return (
    <Dialog title={p.name} onClose={closeModal}>
      {p.note && <Note>{p.note}</Note>}
      <Away {...at} />
      <p className="muted">Fonte: {p.source.label}{p.source.kind !== 'official' && ' (não oficial)'}, conferido {fmtAge(new Date(p.lastChecked).getTime())}</p>
    </Dialog>
  );
}

const Glyph = ({ kind, color }: { kind: PoiKind; color: string }) => (
  <svg width="38" height="38" viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="11" fill={color} /><g fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" transform="translate(3 3) scale(.75)" dangerouslySetInnerHTML={{ __html: poiGlyph(kind) }} /></svg>
);
function Legend() {
  return (
    <Dialog title="Legenda" onClose={closeModal}>
      <ul className="legend">
        <li><i style={{ background: '#0f9d4a' }} />Você</li>
        <li><i style={{ background: '#0b5fe0' }} />Trilha planejada</li>
        <li><i style={{ background: '#f06a00' }} />Caminho que você percorreu</li>
        <li><i style={{ background: '#d01c2a' }} />Perigo ou trilha fechada</li>
        <li><i style={{ background: 'repeating-linear-gradient(90deg,#d01c2a 0 7px,transparent 7px 13px)' }} />Sem registro de GPS: a reta não é um caminho</li>
        <li><Glyph kind="parking" color="#1d4a8f" />Estacionamento</li>
        <li><Glyph kind="water" color="#0b7285" />Água</li>
        <li><Glyph kind="shelter" color="#5b4a2f" />Abrigo</li>
        <li><Glyph kind="refuge" color="#5b4a2f" />Refúgio</li>
        <li><Glyph kind="viewpoint" color="#4a5568" />Mirante</li>
        <li><Glyph kind="emergency" color="#d01c2a" />Ponto de emergência</li>
      </ul>
      <p className="small muted">Quadrados amarelos são os pontos que você marcou.</p>
    </Dialog>
  );
}

function ReturnDialog() {
  const points = useSession((s) => s.points);
  const [path] = useState(() => buildReturnPath(points));
  const gapM = path.gaps.reduce((s, g) => s + g.lengthM, 0);
  const ok = points.length >= 2;
  return (
    <Dialog title="Voltar ao início" onClose={closeModal}>
      {ok ? <p>São <b>{fmtDistance(path.lengthM)}</b> pelo caminho que você já fez. Funciona sem internet.</p>
        : <Note title="Ainda não há caminho gravado">Ande um pouco com o GPS ligado para o app ter por onde guiar você.</Note>}
      {gapM > 0 && <Note title="Há trechos sem registro">{fmtDistance(gapM)} em linha reta, tracejados em vermelho. Ali o GPS falhou ou estava pausado: escolha a passagem pelo terreno, não pela linha.</Note>}
      <button className="btn big" disabled={!ok} onClick={() => { if (startReturn()) { closeModal(); useUi.setState({ follow: true }); go('minha-trilha'); } }}>Seguir caminho percorrido</button>
      <button className="btn alt" onClick={() => openModal('emergency')}>Preciso de socorro</button>
    </Dialog>
  );
}

function FinishDialog() {
  const a = useSession((s) => s.activity);
  if (!a) return null;
  return (
    <Dialog title="Finalizar a atividade?" onClose={closeModal}>
      <p>O registro para e o alerta de rota é desligado. O trajeto de {fmtDistance(a.distanceM)} fica salvo no aparelho.</p>
      <button className="btn stop" onClick={() => void finish().then((r) => { closeModal(); if (r?.earned.length) { go('conquistas'); toast(r.earned.length === 1 ? `Conquista: ${r.earned[0]!.title}` : `${r.earned.length} novas conquistas`); } else toast('Atividade salva no aparelho'); })}>Finalizar</button>
      <button className="btn alt" onClick={closeModal}>Continuar gravando</button>
    </Dialog>
  );
}
