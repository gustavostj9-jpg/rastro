import { create } from 'zustand';
import type { BBox, LatLon } from '@/types';
import type { MapController } from '@/lib/maps/controller';

export type Modal = 'emergency' | 'settings' | 'filters' | 'marker' | 'legend' | 'return' | 'finish' | { poi: string } | { marker: string } | { report: string; name: string } | { photo: string } | null;

interface UiState {
  modal: Modal;
  /** O mapa acompanha a posição até a pessoa arrastar. */
  follow: boolean;
  map: MapController | null;
  /** O aparelho não conseguiu abrir o mapa (sem WebGL2). O resto do app continua. */
  mapFailed: boolean;
  toast: string | null;
}
export const useUi = create<UiState>()(() => ({ modal: null, follow: false, map: null, mapFailed: false, toast: null }));
export const openModal = (modal: Modal) => useUi.setState({ modal });
export const closeModal = () => useUi.setState({ modal: null });

let timer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string) {
  clearTimeout(timer);
  useUi.setState({ toast: text });
  timer = setTimeout(() => useUi.setState({ toast: null }), 3500);
}
export const visibleArea = (): BBox | null => useUi.getState().map?.visibleBBox() ?? null;
export const mapCenter = (): LatLon | null => useUi.getState().map?.viewCenter() ?? null;
