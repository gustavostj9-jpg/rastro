import { z } from 'zod';
import { bboxSchema, guard, parse, publicJson } from '@/lib/api/http';
import { distance, inBBox, toLatLon } from '@/lib/geo';
import { searchNearby } from '@/lib/providers/registry';

export const maxDuration = 30;

/** Trilhas que começam dentro de uma área: /api/trails?bbox=oeste,sul,leste,norte */
export async function GET(req: Request) {
  const q = parse(z.object({ bbox: bboxSchema }), Object.fromEntries(new URL(req.url).searchParams));
  if (!q.ok) return q.response;
  return guard(async () => {
    const [w, s, e, n] = q.data.bbox;
    const center = { lat: (s + n) / 2, lon: (w + e) / 2 };
    const result = await searchNearby({ ...center, radiusM: distance(center, { lat: n, lon: e }) });
    return publicJson({ ...result, trails: result.trails.filter((t) => inBBox(toLatLon(t.start), q.data.bbox)) },
      result.sources.every((x) => x.ok) ? 3600 : 30);
  });
}
