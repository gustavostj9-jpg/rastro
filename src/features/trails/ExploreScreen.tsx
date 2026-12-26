'use client';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, LoaderCircle, LocateFixed, Search, Settings, SlidersHorizontal } from 'lucide-react';
import type { Trail } from '@/types';
import { GPS_ERROR_TEXT, turnOnGps } from '@/components/GpsPill';
import { DifficultyTag, Note, StatusTag } from '@/components/ui';
import { mapCenter, openModal, useUi } from '@/components/ui-store';
import { distance, toLatLon } from '@/lib/geo';
import { fmtDistance, fmtDuration, fmtMeters, SHAPE_LABEL } from '@/lib/geo/format';
import { DEFAULT_REGION } from '@/lib/maps/defaults';
import { go } from '@/lib/router';
import { useSession } from '@/lib/session/store';
import { activeFilters, applyFilters, matchesTaste, searchTrails, useTrails } from './store';

export function ExploreScreen() {
  const { center, fromGps, trails, loading, error, savedOnly, sources, filters, details } = useTrails();
  const { fix, gpsOn, gpsError } = useSession();
  const map = useUi((s) => s.map);
  const [open, setOpen] = useState(true);
  const { taste, pace } = useSession((s) => s.prefs);
  const filtered = applyFilters(trails, filters);
  const { unknownGain } = filtered;
  // Ordem estável: as que combinam primeiro, e dentro de cada grupo a mais próxima.
  const shown = [...filtered.shown].sort((a, b) => Number(matchesTaste(b, taste) === true) - Number(matchesTaste(a, taste) === true));
  const n = activeFilters(filters);

  // Primeira busca, e de novo quando a pessoa aparece longe do ponto da última.
  useEffect(() => {
    const s = useTrails.getState();
    if (fix && (!s.fromGps || distance(s.center, fix) > 5000)) {
      void searchTrails({ lat: fix.lat, lon: fix.lon }, true);
    } else if (!s.trails.length && !s.loading) void searchTrails(s.center, s.fromGps);
  }, [fix]);
  // O mapa pode ficar pronto depois do GPS: centraliza quando os dois existirem, uma vez só.
  const placed = useRef(false);
  useEffect(() => {
    if (!map || !fix || placed.current) return;
    placed.current = true;
    if (!useSession.getState().activity) map.center(fix, 12);
  }, [map, fix]);

  const failed = sources.filter((s) => !s.ok);
  const useMine = () => {
    turnOnGps();
    if (fix) { map?.center(fix, 12); void searchTrails(fix, true); }
  };
  return (
    <>
      <div className="top">
        <button className="pill grow" onClick={() => { const c = mapCenter(); if (c) void searchTrails(c, false); }}>
          {loading ? <LoaderCircle size={21} className="spin" aria-hidden /> : <Search size={21} aria-hidden />}<span>{loading ? 'Buscando trilhas' : 'Buscar nesta área'}</span>
        </button>
        <button className="icon-btn" onClick={() => openModal('filters')} aria-label={n ? `Filtros, ${n} ativos` : 'Filtros'}><SlidersHorizontal size={23} />{n > 0 && <span className="count">{n}</span>}</button>
        <button className="icon-btn" onClick={() => openModal('settings')} aria-label="Ajustes"><Settings size={23} /></button>
      </div>
      <div className="fabs"><button className="icon-btn" onClick={useMine} aria-label="Usar minha localização"><LocateFixed size={27} /></button></div>
      <section className={`sheet ${open ? '' : 'low'}`} aria-label="Trilhas encontradas">
        <div className="sheet-head">
          <div>
            <h2>{fromGps ? 'Perto de você' : 'Trilhas nesta área'}</h2>
            <p className="muted small" role="status">
              {loading && !shown.length ? 'Consultando as fontes' : `${shown.length} ${shown.length === 1 ? 'trilha' : 'trilhas'}${savedOnly && !loading ? ', salvas no aparelho' : ''}`}
              {!fromGps && !fix && center && `, a partir de ${DEFAULT_REGION}`}
            </p>
          </div>
          <button className="ghost" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Recolher lista' : 'Abrir lista'}>{open ? <ChevronDown size={28} /> : <ChevronUp size={28} />}</button>
        </div>
        <div className="sheet-body">
          {gpsError && <Note>{GPS_ERROR_TEXT[gpsError]}</Note>}
          {!gpsOn && !gpsError && !fix && <button className="btn alt" onClick={useMine}><LocateFixed size={21} aria-hidden />Usar minha localização</button>}
          {error && <Note action={<button className="link" onClick={() => void searchTrails(center, fromGps)}>Tentar de novo</button>}>{error}</Note>}
          {failed.length > 0 && <Note>Sem resposta de {failed.map((f) => f.label).join(', ')}. Pode haver outras trilhas aqui.</Note>}
          {unknownGain > 0 && <Note tone="plain" icon={<span />}>{unknownGain} {unknownGain === 1 ? 'trilha ficou' : 'trilhas ficaram'} de fora por não ter desnível informado.</Note>}
          {filters.maxDurationH != null && shown.some((t) => t.elevation.gainM == null) && <Note tone="plain" icon={<span />}>Algumas durações não contam as subidas. Abra a trilha para ver o tempo real estimado.</Note>}
          {!loading && !shown.length && (n
            ? <p>Nenhuma trilha com esses filtros. <button className="link" onClick={() => openModal('filters')}>Mudar filtros</button></p>
            : <p>Nenhuma trilha encontrada aqui. Mova o mapa e toque em “Buscar nesta área”.</p>)}
          <ul>{shown.map((t) => <li key={t.id}><TrailRow trail={details[t.id] ?? t} from={fix} pace={pace} match={matchesTaste(details[t.id] ?? t, taste) === true} /></li>)}</ul>
        </div>
      </section>
    </>
  );
}

function TrailRow({ trail: t, from, pace, match }: { trail: Trail; from: { lat: number; lon: number } | null; pace: number; match: boolean }) {
  return (
    <button className="trail" onClick={() => go('trilha', t.id)}>
      <h3>{t.name}</h3>
      <p className="facts num">
        <span>{fmtDistance(t.distanceM)}</span><span>{fmtDuration(t.durationMin * pace)}{t.elevation.gainM == null && ', sem contar as subidas'}</span>
        {t.elevation.gainM != null && <span>↑ {fmtMeters(t.elevation.gainM)}</span>}
        {from && <span>a {fmtDistance(distance(from, toLatLon(t.start)))} de você</span>}
      </p>
      <p className="tags">
        {match && <span className="tag match">Combina com você</span>}
        {t.source.kind === 'official' && <span className="tag official">Oficial</span>}
        {t.source.kind === 'demo' && <span className="tag demo">Trilha fictícia</span>}
        <StatusTag value={t.status} /><DifficultyTag value={t.difficulty} estimated={t.difficultyEstimated} /><span className="tag">{SHAPE_LABEL[t.shape]}</span>
      </p>
    </button>
  );
}
