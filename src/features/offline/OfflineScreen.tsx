'use client';
import { useEffect, useState } from 'react';
import { Download, RefreshCw, Settings, Trash2 } from 'lucide-react';
import type { OfflineRegion } from '@/types';
import { Note } from '@/components/ui';
import { openModal, toast, visibleArea } from '@/components/ui-store';
import { useOnline } from '@/hooks';
import { fmtBytes, fmtDate, fmtDateTime } from '@/lib/geo/format';
import { TILE_SOURCE } from '@/lib/maps/tileSource';
import { deleteRegion, isRegionInUse, planArea } from '@/lib/offline/regions';
import { usePwa } from '@/lib/pwa/register';
import { go } from '@/lib/router';
import { useSession } from '@/lib/session/store';
import { syncNow, useSync } from '@/lib/sync/engine';
import { GUIDE_VERSION } from '@/features/survival/content';
import { downloadArea, redownload, refreshRegions, useDownloads } from './downloads';
import { Progress } from './DownloadTrail';

export function OfflineScreen() {
  const { regions, job, storage, lastError } = useDownloads();
  const { offlineReady, installEvent, installed } = usePwa();
  const online = useOnline();
  useEffect(() => { void refreshRegions(); }, []);
  const total = regions?.reduce((s, r) => s + r.bytes, 0) ?? 0;
  return (
    <div className="page">
      <div className="page-head"><h1>Offline</h1><button className="icon-btn" onClick={() => openModal('settings')} aria-label="Ajustes"><Settings size={23} /></button></div>

      {offlineReady === false && <Note title="O app ainda não abre sem internet">Mantenha esta página aberta com internet por um momento e volte aqui.</Note>}
      {!installed && installEvent && <div className="block"><h2>Instalar no telefone</h2><p>Instalado, o app abre pelo ícone e o telefone preserva melhor os mapas.</p><button className="btn" onClick={() => { void installEvent.prompt(); usePwa.setState({ installEvent: null }); }}>Instalar</button></div>}
      {lastError && <Note>{lastError}</Note>}
      {job && <div className="block"><Progress /></div>}

      <div className="block">
        <h2>Mapas no aparelho</h2>
        {regions?.length === 0 && <p>Nenhum mapa salvo. Baixe antes de sair: na trilha, sem internet, o que não foi baixado não aparece.</p>}
        <ul className="rows">{regions?.map((r) => <Region key={r.id} region={r} busy={!!job} online={online} />)}</ul>
        {!!regions?.length && <p className="small muted num">{fmtBytes(total)} em mapas{storage && `, ${fmtBytes(storage.free)} livres para o app`}.{storage && !storage.persisted && ' O telefone pode limpar estes dados se faltar espaço. Instalar o app reduz o risco.'}</p>}
        <button className="btn alt" onClick={() => go('')}>Escolher uma trilha para baixar</button>
      </div>
      <AreaDownload disabled={!!job || !online} />
      <SyncBlock online={online} />
    </div>
  );
}

function Region({ region: r, busy, online }: { region: OfflineRegion; busy: boolean; online: boolean }) {
  const activity = useSession((s) => s.activity);
  const [asking, setAsking] = useState(false);
  const inUse = isRegionInUse(r, activity);
  const remove = async () => {
    try { await deleteRegion(r.id); toast('Mapa apagado'); } catch (e) { toast(e instanceof Error ? e.message : 'Não foi possível apagar.'); }
    setAsking(false);
    await refreshRegions();
  };
  return (
    <li className="stack">
      <div>
        <h3>{r.name}</h3>
        <p className="num">{fmtBytes(r.bytes)}{r.status === 'ready' ? '' : `, ${r.tilesDone} de ${r.tiles.length} partes`}</p>
        <p className="small muted">Atualizado em {fmtDateTime(r.updatedAt)}, pacote {r.packageVersion.slice(0, 7)}</p>
        {r.status !== 'ready' && <p style={{ color: 'var(--danger)', fontWeight: 700 }}>Incompleto: não conte com este mapa na trilha.</p>}
        {inUse && <p className="small"><b>Em uso pela atividade atual.</b> Não pode ser apagado.</p>}
      </div>
      {asking
        ? <div className="btns"><button className="btn stop" onClick={() => void remove()}>Apagar</button><button className="btn alt" onClick={() => setAsking(false)}>Manter</button></div>
        : <div className="btns">
            <button className="btn alt" disabled={busy || !online} onClick={() => void redownload(r, r.status === 'ready')}><RefreshCw size={20} aria-hidden />{r.status === 'ready' ? 'Atualizar' : 'Continuar'}</button>
            <button className="btn alt" disabled={busy || inUse} onClick={() => setAsking(true)}><Trash2 size={20} aria-hidden />Apagar</button>
          </div>}
    </li>
  );
}

function AreaDownload({ disabled }: { disabled: boolean }) {
  const [plan, setPlan] = useState<{ bytes: number; zoom: number; bbox: [number, number, number, number] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const measure = () => {
    const bbox = visibleArea();
    if (!bbox) return;
    try { const p = planArea('x', 'x', bbox); setPlan({ bytes: p.estimatedBytes, zoom: p.maxZoom, bbox }); setError(null); }
    catch (e) { setPlan(null); setError(e instanceof Error ? e.message : 'Falhou'); }
  };
  return (
    <div className="block">
      <h2>Baixar uma área</h2>
      <p>Enquadre a região na aba Mapa e volte aqui. O download inclui mapa, pontos de interesse e guia de emergência.</p>
      {error && <Note>{error}</Note>}
      {plan ? (
        <>
          <p className="num">Tamanho estimado: <b>{fmtBytes(plan.bytes)}</b>{plan.zoom < 15 && '. Área grande: o mapa terá menos detalhe'}</p>
          <label><b>Nome</b><input type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Fim de semana no Canigou" /></label>
          <button className="btn" disabled={disabled} onClick={() => { void downloadArea(name.trim() || `Área de ${fmtDate(Date.now())}`, plan.bbox); setPlan(null); setName(''); }}><Download size={21} aria-hidden />Baixar área</button>
        </>
      ) : <div className="btns"><button className="btn alt" onClick={() => go('mapa')}>Abrir o mapa</button><button className="btn alt" onClick={measure}>Usar área atual</button></div>}
      <p className="small muted">Mapa: {TILE_SOURCE.label}. Não inclui imagens de satélite: elas nunca chegam ao telefone sem internet.</p>
    </div>
  );
}

function SyncBlock({ online }: { online: boolean }) {
  const s = useSync();
  return (
    <div className="block">
      <h2>Sincronização</h2>
      <p role="status">{s.running ? 'Verificando atualizações' : s.lastSuccessAt ? `Dados atualizados em ${fmtDateTime(s.lastSuccessAt)}` : 'Dados ainda não verificados'}</p>
      {s.error && <Note>{s.error}</Note>}
      {s.pending > 0 && <p className="small muted">{s.pending} {s.pending === 1 ? 'item aguarda' : 'itens aguardam'} envio. {s.uploadsUnavailable ? 'O servidor ainda não guarda atividades; elas ficam só neste aparelho.' : ''}</p>}
      <button className="btn alt" disabled={!online || s.running} onClick={() => void syncNow(true)}><RefreshCw size={20} aria-hidden className={s.running ? 'spin' : ''} />Verificar agora</button>
      <p className="small muted">Guia de emergência versão {GUIDE_VERSION}, salvo com o app.</p>
    </div>
  );
}
