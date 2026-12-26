import type { Map as MapLibreMap } from 'maplibre-gl';
import type { MarkerKind, PoiKind } from '@/types';

/** Ícones desenhados localmente: o mapa não depende de sprites nem fontes externas. Grade de 24×24. */
const GLYPH: Record<PoiKind | MarkerKind | 'start' | 'end', string> = {
  parking: '<path d="M9 18V6h4a3.5 3.5 0 0 1 0 7H9"/>',
  water: '<path d="M12 5c3 3.6 4.8 6 4.8 8.6a4.8 4.8 0 0 1-9.6 0C7.200 11 9 8.600 12 5z"/>',
  shelter: '<path d="M5 13l7-7 7 7M8 11v7M16 11v7"/>',
  refuge: '<path d="M5 12l7-6 7 6M7 11v7h10v-7M11 18v-4h2v4"/>',
  viewpoint: '<path d="M4 17l5-8 3.500 5L15 10l5 7z"/>',
  danger: '<path d="M12 6v7M12 17v.4"/>',
  emergency: '<path d="M12 6v12M6 12h12"/>',
  car: '<path d="M5 15v-3l2-4h10l2 4v3zM8 17v-2M16 17v-2"/>',
  camp: '<path d="M12 6l7 12H5zM12 13l2.500 5"/>',
  meeting: '<path d="M8 18V6l9 3-9 4"/>',
  other: '<circle cx="12" cy="12" r="3.500"/>',
  start: '<path d="M9 6.500l8 5.500-8 5.500z"/>',
  end: '<path d="M8 18V6h9l-2 3 2 3H8"/>',
};

const COLOR: Record<string, string> = {
  parking: '#1d4a8f', water: '#0b7285', shelter: '#5b4a2f', refuge: '#5b4a2f', viewpoint: '#4a5568',
  danger: '#d01c2a', emergency: '#d01c2a', start: '#10201a', end: '#10201a',
};

export const poiGlyph = (kind: keyof typeof GLYPH) => GLYPH[kind];

function svg(kind: keyof typeof GLYPH, mine: boolean): string {
  const fill = kind === 'danger' ? COLOR.danger! : mine ? '#ffd21f' : COLOR[kind] ?? '#10201a';
  const ink = mine && kind !== 'danger' ? '#10201a' : '#ffffff';
  const shape = kind === 'danger'
    ? '<path d="M24 5L44 41H4z" stroke-linejoin="round"/>'
    : mine ? '<rect x="7" y="7" width="34" height="34" rx="7"/>' : '<circle cx="24" cy="24" r="18"/>';
  const dy = kind === 'danger' ? 16 : 12;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 48 48"><g fill="${fill}" stroke="#fff" stroke-width="3">${shape}</g><g transform="translate(12 ${dy})" fill="none" stroke="${ink}" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round">${GLYPH[kind]}</g></svg>`;
}

export async function addIcons(map: MapLibreMap): Promise<void> {
  const kinds = Object.keys(GLYPH) as (keyof typeof GLYPH)[];
  await Promise.all(kinds.flatMap((k) => [false, true].map(async (mine) => {
    const img = new Image(96, 96);
    img.src = `data:image/svg+xml;utf8,${encodeURIComponent(svg(k, mine))}`;
    await img.decode();
    const id = `${mine ? 'my' : 'poi'}-${k}`;
    if (!map.hasImage(id)) map.addImage(id, img, { pixelRatio: 3 });
  })));
}
