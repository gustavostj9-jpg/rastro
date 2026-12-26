/**
 * Mapa base. O padrão é o Plan IGN v2 da Géoplateforme (IGN), sem chave e sob Licence Ouverte 2.0.
 *
 * NÃO troque por tile.openstreetmap.org: a política deles proíbe download para uso offline.
 * Imagens de satélite só entram aqui se a licença do fornecedor permitir armazenamento prévio.
 */
export interface TileSource {
  id: string;
  label: string;
  template: string;
  attribution: string;
  maxZoom: number;
  /** Área coberta; fora dela o app avisa em vez de baixar quadrados vazios. */
  coverage: [number, number, number, number] | null;
}

const IGN: TileSource = {
  id: 'ign-plan-v2',
  label: 'Plan IGN',
  template:
    'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
  attribution: '© IGN – Géoplateforme',
  maxZoom: 18,
  coverage: [-5.6, 41.2, 9.8, 51.2],
};

const custom = process.env.NEXT_PUBLIC_TILE_URL;

export const TILE_SOURCE: TileSource = custom
  ? {
      id: process.env.NEXT_PUBLIC_TILE_SOURCE_ID || 'custom',
      label: process.env.NEXT_PUBLIC_TILE_SOURCE_ID || 'Mapa',
      template: custom,
      attribution: process.env.NEXT_PUBLIC_TILE_ATTRIBUTION || '',
      maxZoom: Number(process.env.NEXT_PUBLIC_TILE_MAX_ZOOM) || 17,
      coverage: null,
    }
  : IGN;

export const tileUrl = (z: number, x: number, y: number) =>
  TILE_SOURCE.template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
export const tileKey = (zxy: string, sourceId = TILE_SOURCE.id) => `${sourceId}/${zxy}`;
