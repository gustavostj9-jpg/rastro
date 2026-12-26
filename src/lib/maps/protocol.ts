import type { AddProtocolAction } from 'maplibre-gl';
import { db } from '@/lib/offline/db';
import { isImage } from '@/lib/offline/tiles';
import { tileKey, tileUrl } from './tileSource';

export const PROTOCOL = 'rastro';

async function stored(zxy: string): Promise<ArrayBuffer | null> {
  try {
    const row = await (await db()).get('tiles', tileKey(zxy));
    return row && isImage(row.data) ? row.data : null;
  } catch {
    return null;
  }
}

/** Recorta e amplia um quadrado de zoom menor quando o detalhe não foi baixado. */
async function fromParent(z: number, x: number, y: number): Promise<ImageBitmap | null> {
  for (let up = 1; up <= 5 && z - up >= 0; up++) {
    const data = await stored(`${z - up}/${x >> up}/${y >> up}`);
    if (!data) continue;
    const img = await createImageBitmap(new Blob([data]));
    const n = 2 ** up;
    const size = img.width / n;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    canvas.getContext('2d')!.drawImage(img, (x % n) * size, (y % n) * size, size, size, 0, 0, 256, 256);
    img.close();
    return createImageBitmap(canvas);
  }
  return null;
}

/**
 * Ordem: aparelho → internet → ampliação do que houver no aparelho.
 * O mapa salvo vem sempre primeiro, então a navegação não depende da rede nem da fonte externa.
 */
export const tileProtocol: AddProtocolAction = async (params, abort) => {
  const zxy = params.url.replace(`${PROTOCOL}://`, '');
  const [z, x, y] = zxy.split('/').map(Number) as [number, number, number];
  const local = await stored(zxy);
  if (local) return { data: local };
  if (navigator.onLine) {
    try {
      const res = await fetch(tileUrl(z, x, y), {
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10_000)]),
      });
      if (res.ok) {
        const data = await res.arrayBuffer();
        if (isImage(data)) return { data };
      }
    } catch {
      if (abort.signal.aborted) throw new DOMException('cancelado', 'AbortError');
    }
  }
  const scaled = await fromParent(z, x, y);
  if (scaled) return { data: scaled };
  throw new Error('Sem mapa para esta área');
};
