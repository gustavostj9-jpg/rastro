import type { BBox, LatLon, Position } from '@/types';
import { distance, padBBox } from '@/lib/geo';

export const OFFLINE_MIN_ZOOM = 9;
export const OFFLINE_MAX_ZOOM = 16;
/** Limite por região: protege a fonte pública e o espaço do aparelho. */
export const MAX_TILES_PER_REGION = 4000;
/** Média usada só na estimativa antes do download; depois mostramos o tamanho real. */
export const EST_TILE_BYTES = 32 * 1024;

export function lonLatToTile(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z;
  const clampLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const r = (clampLat * Math.PI) / 180;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return [Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, y))];
}

function addBox(out: Set<string>, box: BBox, z: number) {
  const [x0, y0] = lonLatToTile(box[0], box[3], z);
  const [x1, y1] = lonLatToTile(box[2], box[1], z);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.add(`${z}/${x}/${y}`);
}

export function countTiles(box: BBox, minZ: number, maxZ: number): number {
  let n = 0;
  for (let z = minZ; z <= maxZ; z++) {
    const [x0, y0] = lonLatToTile(box[0], box[3], z);
    const [x1, y1] = lonLatToTile(box[2], box[1], z);
    n += (x1 - x0 + 1) * (y1 - y0 + 1);
  }
  return n;
}

/** Região inteira, do zoom menor ao maior: se o download parar, o mapa geral já está salvo. */
export function tilesForBBox(bbox: BBox, minZ = OFFLINE_MIN_ZOOM, maxZ = OFFLINE_MAX_ZOOM): string[] {
  // Conta antes de listar: um país inteiro geraria milhões de quadrados e travaria o telefone.
  if (countTiles(bbox, minZ, maxZ) > MAX_TILES_PER_REGION) return [];
  const out = new Set<string>();
  for (let z = minZ; z <= maxZ; z++) addBox(out, bbox, z);
  return [...out];
}

/** Só o corredor ao redor da trilha: bem menos espaço, com margem para quem se desviar. */
export function tilesForTrail(
  lines: Position[][], bufferM = 1000, minZ = OFFLINE_MIN_ZOOM, maxZ = OFFLINE_MAX_ZOOM,
): string[] {
  const samples: LatLon[] = [];
  for (const line of lines) {
    let prev: LatLon | null = null;
    for (const p of line) {
      const cur = { lon: p[0], lat: p[1] };
      if (prev) {
        const steps = Math.ceil(distance(prev, cur) / (bufferM / 2));
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          samples.push({ lon: prev.lon + t * (cur.lon - prev.lon), lat: prev.lat + t * (cur.lat - prev.lat) });
        }
      }
      if (!samples.length || distance(samples[samples.length - 1]!, cur) > bufferM / 4 || p === line[line.length - 1])
        samples.push(cur);
      prev = cur;
    }
  }
  const out = new Set<string>();
  for (let z = minZ; z <= maxZ; z++)
    for (const s of samples) addBox(out, padBBox([s.lon, s.lat, s.lon, s.lat], bufferM), z);
  return [...out];
}

/** Maior zoom que cabe no limite de quadrados. */
export function fitZoom(build: (maxZ: number) => string[]): { tiles: string[]; maxZoom: number } {
  for (let z = OFFLINE_MAX_ZOOM; z > 12; z--) {
    const tiles = build(z);
    if (tiles.length > 0 && tiles.length <= MAX_TILES_PER_REGION) return { tiles, maxZoom: z };
  }
  return { tiles: [], maxZoom: 0 };
}

/** Confere a assinatura do arquivo: página de erro salva como mapa não pode passar por mapa. */
export function isImage(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 24) return false;
  const b = new Uint8Array(buf, 0, 12);
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const jpg = b[0] === 0xff && b[1] === 0xd8;
  const webp = b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45;
  return png || jpg || webp;
}
