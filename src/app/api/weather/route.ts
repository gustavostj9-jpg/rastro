import { z } from 'zod';
import { guard, latSchema, lonSchema, parse, publicJson } from '@/lib/api/http';
import { metNorwayUrl, parseMetNorway } from '@/lib/weather/sources';

const schema = z.object({ lat: latSchema, lon: lonSchema, elevation: z.coerce.number().min(-100).max(9000).optional() });

/** Reserva para quando a fonte principal não responde ao aparelho. Dados: MET Norway, CC BY 4.0. */
export async function GET(req: Request) {
  const q = parse(schema, Object.fromEntries(new URL(req.url).searchParams));
  if (!q.ok) return q.response;
  const { lat, lon, elevation = null } = q.data;
  return guard(async () => {
    const res = await fetch(metNorwayUrl(lat, lon, elevation), {
      headers: { 'User-Agent': process.env.APP_USER_AGENT || 'Rastro/0.1 github.com/gustavostj9-jpg/rastro' },
      signal: AbortSignal.timeout(10_000), next: { revalidate: 1800 },
    });
    if (!res.ok) throw new Error(`MET Norway respondeu ${res.status}`);
    return publicJson(parseMetNorway(await res.json(), lat, lon, elevation), 900);
  });
}
