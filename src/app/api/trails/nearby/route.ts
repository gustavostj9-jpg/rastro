import { z } from 'zod';
import { guard, latSchema, lonSchema, parse, publicJson } from '@/lib/api/http';
import { searchNearby } from '@/lib/providers/registry';

export const maxDuration = 30;
const schema = z.object({ lat: latSchema, lon: lonSchema, radius: z.coerce.number().min(500).max(50_000).default(15_000) });

export async function GET(req: Request) {
  const q = parse(schema, Object.fromEntries(new URL(req.url).searchParams));
  if (!q.ok) return q.response;
  return guard(async () => {
    const result = await searchNearby({ lat: q.data.lat, lon: q.data.lon, radiusM: q.data.radius });
    // Resultado parcial fica pouco tempo em cache, para não esconder trilhas depois que a fonte voltar.
    return publicJson(result, result.sources.every((s) => s.ok) ? 3600 : 30);
  });
}
