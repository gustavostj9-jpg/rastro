'use client';
import { useEffect, useMemo, useRef } from 'react';
import type { Screen } from '@/lib/screens';
import type { PointOfInterest, Trail } from '@/types';
import { useCommunity } from '@/lib/community/service';
import { REPORT_LABEL } from '@/lib/community/types';
import { MapController } from '@/lib/maps/controller';
import { STALE_FIX_MS } from '@/lib/gps/quality';
import { useSession } from '@/lib/session/store';
import { applyFilters, loadPois, trailBBox, useTrails } from '@/features/trails/store';
import { useDark, useHeading, useNow } from '@/hooks';
import { go } from '@/lib/router';
import { openModal, useUi } from './ui-store';

/** Uma única instância do mapa, viva por trás de todas as telas: trocar de aba não recarrega nada. */
export function MapCanvas({ screen, trail }: { screen: Screen; trail: Trail | null }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useUi((s) => s.map);
  const follow = useUi((s) => s.follow);
  const dark = useDark();
  const heading = useHeading();
  const now = useNow(10_000);

  const { trails, filters, pois } = useTrails();
  const { fix, points, markers, returnPath } = useSession();
  const reports = useCommunity((s) => (trail ? s.byTrail[trail.id]?.reports : undefined));
  // Aviso de perigo com posição aparece no mapa como qualquer outro perigo, com a origem no detalhe.
  useEffect(() => {
    const at = (reports ?? []).filter((r) => r.lat != null && r.lon != null && r.kind !== 'info');
    if (!at.length) return;
    useTrails.setState((s) => {
      const known = new Set(s.pois.map((p) => p.id));
      const add: PointOfInterest[] = at.filter((r) => !known.has(`report:${r.id}`)).map((r) => ({
        id: `report:${r.id}`, kind: r.kind === 'water_dry' ? 'water' : 'danger', name: `Aviso: ${REPORT_LABEL[r.kind]}`, ...(r.note ? { note: r.note } : {}),
        position: [r.lon!, r.lat!], source: { id: 'community', label: `${r.author}, usuário do app`, kind: 'community' }, lastChecked: r.createdAt,
      }));
      return add.length ? { pois: [...s.pois, ...add] } : {};
    });
  }, [reports]);

  useEffect(() => {
    let c: MapController;
    try {
      c = new MapController(box.current!, {
        onTrail: (id) => go('trilha', id),
        onPoi: (id) => openModal({ poi: id }),
        onMarker: (id) => openModal({ marker: id }),
        onUserPan: () => useUi.setState({ follow: false }),
      });
    } catch (e) {
      // Sem mapa, a pessoa ainda precisa de GPS, volta guiada, guia e SOS: nunca derrubar o app.
      console.warn('[mapa]', e);
      useUi.setState({ mapFailed: true });
      return;
    }
    useUi.setState({ map: c, mapFailed: false });
    return () => { useUi.setState({ map: null }); c.destroy(); };
  }, []);

  useEffect(() => { map?.setDark(dark); }, [map, dark]);

  const shown = useMemo(() => applyFilters(trails, filters).shown, [trails, filters]);
  useEffect(() => { map?.setTrails(screen === '' || screen === 'mapa' ? shown : []); }, [map, shown, screen]);
  useEffect(() => { map?.setPlanned(screen === '' ? null : trail); }, [map, trail, screen]);
  useEffect(() => { map?.setTrack(points); }, [map, points]);
  useEffect(() => { map?.setReturn(returnPath?.line ?? null); }, [map, returnPath]);
  useEffect(() => { map?.setMarkers(markers); }, [map, markers]);
  useEffect(() => { map?.setPois(screen === '' ? pois.filter((p) => p.kind === 'danger') : pois); }, [map, pois, screen]);

  const stale = !!fix && now - fix.timestamp > STALE_FIX_MS;
  useEffect(() => { map?.setUser(fix, heading, stale); }, [map, fix, heading, stale]);
  useEffect(() => { if (follow && fix) map?.center(fix, 15); }, [map, follow, fix]);

  // Pontos de interesse da trilha escolhida e, na aba Mapa, da área visível.
  const trailId = trail?.id;
  useEffect(() => { if (trail) void loadPois(trailBBox(trail)); /* só quando muda a trilha */ }, [trailId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!map || screen !== 'mapa') return;
    let t: ReturnType<typeof setTimeout>;
    const load = () => { clearTimeout(t); t = setTimeout(() => { if (map.map.getZoom() >= 12) void loadPois(map.visibleBBox()); }, 700); };
    load();
    map.map.on('moveend', load);
    return () => { clearTimeout(t); map.map.off('moveend', load); };
  }, [map, screen]);

  // Informa ao mapa quanto dele está coberto pelo painel.
  useEffect(() => {
    if (!map) return;
    const app = box.current!.parentElement!;
    const measure = () => {
      const sheet = app.querySelector<HTMLElement>('.sheet');
      const wide = matchMedia('(min-width: 900px)').matches;
      const h = sheet?.offsetHeight ?? 0;
      app.style.setProperty('--sheet-h', `${wide ? 0 : h}px`);
      map.setPadding(wide ? { top: 70, bottom: 20, left: sheet ? 530 : 110, right: 80 } : { top: 70, bottom: h + 76, left: 0, right: 0 });
    };
    const ro = new ResizeObserver(measure);
    const attach = () => { ro.disconnect(); ro.observe(app); const s = app.querySelector('.sheet'); if (s) ro.observe(s); measure(); };
    attach();
    const mo = new MutationObserver(attach);
    mo.observe(app, { childList: true });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const t = setTimeout(() => {
      if (screen === 'trilha' && trail) { useUi.setState({ follow: false }); map.fitTrail(trail); }
      if (screen === 'minha-trilha' && useSession.getState().activity) useUi.setState({ follow: true });
    }, 60);
    return () => clearTimeout(t);
  }, [map, screen, trailId]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="map" ref={box} role="region" aria-label="Mapa" />;
}
