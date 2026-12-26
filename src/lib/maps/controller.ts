import {
  addProtocol, AttributionControl, Map as MapLibreMap, Marker, ScaleControl, setWorkerUrl,
  type GeoJSONSource, type MapLayerMouseEvent, type StyleSpecification,
} from 'maplibre-gl';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { ActivityPoint, BBox, GpsFix, LatLon, PointOfInterest, Trail, UserMarker } from '@/types';
import { bboxOf, toLatLon } from '@/lib/geo';
import { DEFAULT_CENTER } from './defaults';
import { addIcons } from './icons';
import { PROTOCOL, tileProtocol } from './protocol';
import { TILE_SOURCE } from './tileSource';

const BLUE = '#0b5fe0', ORANGE = '#f06a00', RED = '#d01c2a', GREEN = '#0f9d4a';
type SourceId = 'trails' | 'planned' | 'track' | 'gaps' | 'return' | 'accuracy' | 'pois' | 'markers' | 'ends';
const SOURCES: SourceId[] = ['trails', 'planned', 'track', 'gaps', 'return', 'accuracy', 'pois', 'markers', 'ends'];

const fc = (features: Feature[] = []): FeatureCollection => ({ type: 'FeatureCollection', features });
const feat = (geometry: Geometry, properties: Record<string, unknown> = {}): Feature => ({ type: 'Feature', geometry, properties });
const lineOf = (p: LatLon[]): Geometry => ({ type: 'LineString', coordinates: p.map((x) => [x.lon, x.lat]) });

function style(): StyleSpecification {
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  return {
    version: 8,
    sources: {
      base: { type: 'raster', tiles: [`${PROTOCOL}://{z}/{x}/{y}`], tileSize: 256, minzoom: 0, maxzoom: TILE_SOURCE.maxZoom, attribution: TILE_SOURCE.attribution },
      ...Object.fromEntries(SOURCES.map((id) => [id, { type: 'geojson' as const, data: fc() }])),
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#dfe5dd' } },
      { id: 'base', type: 'raster', source: 'base', paint: { 'raster-fade-duration': 120 } },
      { id: 'accuracy', type: 'fill', source: 'accuracy', paint: { 'fill-color': GREEN, 'fill-opacity': 0.14, 'fill-outline-color': GREEN } },
      { id: 'trails-case', type: 'line', source: 'trails', layout: round, paint: { 'line-color': '#fff', 'line-width': 6, 'line-opacity': 0.9 } },
      { id: 'trails', type: 'line', source: 'trails', layout: round, paint: { 'line-color': ['case', ['get', 'closed'], RED, BLUE], 'line-width': 3 } },
      { id: 'planned-case', type: 'line', source: 'planned', layout: round, paint: { 'line-color': '#fff', 'line-width': 10 } },
      { id: 'planned', type: 'line', source: 'planned', layout: round, paint: { 'line-color': ['case', ['get', 'closed'], RED, BLUE], 'line-width': 6 } },
      { id: 'track-case', type: 'line', source: 'track', layout: round, paint: { 'line-color': '#fff', 'line-width': 8 } },
      { id: 'track', type: 'line', source: 'track', layout: round, paint: { 'line-color': ORANGE, 'line-width': 5 } },
      { id: 'return-case', type: 'line', source: 'return', layout: round, paint: { 'line-color': '#10201a', 'line-width': 12 } },
      { id: 'return', type: 'line', source: 'return', layout: round, paint: { 'line-color': ORANGE, 'line-width': 7 } },
      { id: 'gaps', type: 'line', source: 'gaps', paint: { 'line-color': RED, 'line-width': 3, 'line-dasharray': [1.5, 1.5] } },
      { id: 'ends', type: 'symbol', source: 'ends', layout: { 'icon-image': ['concat', 'poi-', ['get', 'kind']], 'icon-allow-overlap': true } },
      { id: 'pois', type: 'symbol', source: 'pois', layout: { 'icon-image': ['concat', 'poi-', ['get', 'kind']], 'symbol-sort-key': ['get', 'rank'], 'icon-padding': 1 } },
      { id: 'markers', type: 'symbol', source: 'markers', layout: { 'icon-image': ['concat', 'my-', ['get', 'kind']], 'icon-allow-overlap': true } },
    ],
  };
}

const RANK: Record<PointOfInterest['kind'], number> = { danger: 0, emergency: 1, refuge: 2, shelter: 3, water: 4, viewpoint: 5, parking: 6 };

export interface MapEvents {
  onTrail(id: string): void;
  onPoi(id: string): void;
  onMarker(id: string): void;
  onUserPan(): void;
}

let ready = false;
function setup() {
  if (ready) return;
  ready = true;
  // Servido pelo próprio app e guardado pelo service worker: o mapa abre sem rede.
  setWorkerUrl('/maplibre/maplibre-gl-worker.mjs');
  addProtocol(PROTOCOL, tileProtocol);
}

/** Tudo que fala com o MapLibre fica aqui. As telas só chamam métodos. */
export class MapController {
  readonly map: MapLibreMap;
  private readonly user: Marker;
  private readonly userEl: HTMLElement;
  private readonly pending = new Map<SourceId, FeatureCollection>();
  private loaded = false;
  private userShown = false;

  constructor(container: HTMLElement, events: MapEvents) {
    setup();
    this.map = new MapLibreMap({
      container, style: style(), center: [DEFAULT_CENTER.lon, DEFAULT_CENTER.lat], zoom: 11, maxZoom: 18, minZoom: 4,
      attributionControl: false, dragRotate: false, pitchWithRotate: false,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.addControl(new AttributionControl({ compact: true, customAttribution: 'Trilhas: © colaboradores do OpenStreetMap (ODbL)' }), 'top-left');
    this.map.addControl(new ScaleControl({ maxWidth: 90, unit: 'metric' }), 'top-left');

    this.userEl = document.createElement('div');
    this.userEl.className = 'me';
    this.userEl.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="me-cone" d="M24 24L12 3a24 24 0 0 1 24 0z"/><circle class="me-dot" cx="24" cy="24" r="9"/></svg>';
    this.user = new Marker({ element: this.userEl });

    this.map.on('load', () => {
      this.loaded = true;
      for (const [id, data] of this.pending) this.push(id, data);
      this.pending.clear();
      void addIcons(this.map);
    });
    // Área sem mapa salvo não é erro do app: o fundo liso e o aviso na tela bastam.
    this.map.on('error', () => undefined);
    this.map.on('dragstart', () => { this.aim = null; events.onUserPan(); });
    this.map.on('zoomstart', (e) => { if (e.originalEvent) this.aim = null; });
    const pick = (layer: string, fn: (id: string) => void) => {
      this.map.on('click', layer, (e: MapLayerMouseEvent) => {
        const id = e.features?.[0]?.properties?.id as string | undefined;
        if (id) { e.preventDefault(); fn(id); }
      });
      this.map.on('mouseenter', layer, () => { this.map.getCanvas().style.cursor = 'pointer'; });
      this.map.on('mouseleave', layer, () => { this.map.getCanvas().style.cursor = ''; });
    };
    pick('trails-case', (id) => events.onTrail(id));
    pick('pois', (id) => events.onPoi(id));
    pick('markers', (id) => events.onMarker(id));
  }

  destroy() { this.user.remove(); this.map.remove(); }

  private push(id: SourceId, data: FeatureCollection) {
    if (!this.loaded) { this.pending.set(id, data); return; }
    this.map.getSource<GeoJSONSource>(id)?.setData(data);
  }

  setDark(dark: boolean) {
    const run = () => {
      this.map.setPaintProperty('base', 'raster-brightness-max', dark ? 0.72 : 1);
      this.map.setPaintProperty('base', 'raster-saturation', dark ? -0.25 : 0);
      this.map.setPaintProperty('bg', 'background-color', dark ? '#26302a' : '#dfe5dd');
    };
    if (this.loaded) run(); else this.map.once('load', run);
  }

  setTrails(trails: Trail[]) {
    this.push('trails', fc(trails.map((t) => feat(t.geometry, { id: t.id, closed: t.status === 'closed' }))));
  }

  setPlanned(trail: Trail | null) {
    if (!trail) { this.push('planned', fc()); this.push('ends', fc()); return; }
    this.push('planned', fc([feat(trail.geometry, { closed: trail.status === 'closed' })]));
    const ends = [feat({ type: 'Point', coordinates: trail.start }, { kind: 'start' })];
    if (trail.shape !== 'loop' && trail.shape !== 'branched') ends.unshift(feat({ type: 'Point', coordinates: trail.end }, { kind: 'end' }));
    for (const w of trail.warnings) if (w.location) ends.push(feat({ type: 'Point', coordinates: w.location }, { kind: 'danger' }));
    this.push('ends', fc(ends));
  }

  /** Trechos sem registro aparecem tracejados: linha cheia ali seria afirmar um caminho que não conhecemos. */
  setTrack(points: ActivityPoint[]) {
    const solid: LatLon[][] = [];
    const gaps: Feature[] = [];
    let run: LatLon[] = [];
    points.forEach((p, i) => {
      if (p.gap && i > 0) {
        solid.push(run);
        run = [];
        gaps.push(feat(lineOf([points[i - 1]!, p])));
      }
      run.push(p);
    });
    solid.push(run);
    this.push('track', fc(solid.filter((l) => l.length > 1).map((l) => feat(lineOf(l)))));
    this.push('gaps', fc(gaps));
  }
  setReturn(line: LatLon[] | null) { this.push('return', fc(line && line.length > 1 ? [feat(lineOf(line))] : [])); }

  setPois(pois: PointOfInterest[]) {
    this.push('pois', fc(pois.map((p) => feat({ type: 'Point', coordinates: p.position }, { id: p.id, kind: p.kind, rank: RANK[p.kind] }))));
  }
  setMarkers(markers: UserMarker[]) {
    this.push('markers', fc(markers.map((m) => feat({ type: 'Point', coordinates: [m.lon, m.lat] }, { id: m.id, kind: m.kind }))));
  }

  setUser(fix: GpsFix | null, heading: number | null, stale: boolean) {
    if (!fix) { this.user.remove(); this.userShown = false; this.push('accuracy', fc()); return; }
    this.user.setLngLat([fix.lon, fix.lat]);
    if (!this.userShown) { this.user.addTo(this.map); this.userShown = true; }
    this.userEl.classList.toggle('me-stale', stale);
    this.userEl.classList.toggle('me-heading', heading != null);
    (this.userEl.firstElementChild as SVGElement).style.transform = `rotate(${heading ?? 0}deg)`;
    const dLat = fix.accuracy / 111_195, dLon = dLat / Math.cos((fix.lat * Math.PI) / 180);
    const ring = Array.from({ length: 49 }, (_, i) => {
      const a = (i / 48) * 2 * Math.PI;
      return [fix.lon + dLon * Math.cos(a), fix.lat + dLat * Math.sin(a)];
    });
    this.push('accuracy', fc([feat({ type: 'Polygon', coordinates: [ring] })]));
  }

  /** Último enquadramento pedido. Mudar a margem interrompe a animação do MapLibre, então é refeito. */
  private aim: (() => void) | null = null;
  private padding = '';
  /** Espaço coberto por painéis, para o conteúdo não ficar escondido atrás deles. */
  setPadding(p: { top: number; bottom: number; left: number; right: number }) {
    const next = JSON.stringify(p);
    if (next === this.padding) return;
    this.padding = next;
    this.map.setPadding(p);
    this.aim?.();
  }
  center(p: LatLon, zoom?: number) {
    this.aim = () => this.map.easeTo({ center: [p.lon, p.lat], ...(zoom ? { zoom: Math.max(zoom, this.map.getZoom()) } : {}), duration: 500 });
    this.aim();
  }
  fit(points: LatLon[]) {
    if (!points.length) return;
    const [w, s, e, n] = bboxOf(points);
    this.aim = () => this.map.fitBounds([[w, s], [e, n]], { padding: 24, maxZoom: 15.5, duration: 600 });
    this.aim();
  }
  fitTrail(t: Trail) { this.fit(t.geometry.coordinates.flat().map(toLatLon)); }
  /** Área realmente visível, descontados os painéis. */
  visibleBBox(): BBox {
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    const p = this.map.getPadding();
    const a = this.map.unproject([p.left ?? 0, h - (p.bottom ?? 0)]);
    const b = this.map.unproject([w - (p.right ?? 0), p.top ?? 0]);
    return [a.lng, a.lat, b.lng, b.lat];
  }
  viewCenter(): LatLon { const c = this.map.getCenter(); return { lat: c.lat, lon: c.lng }; }
}
