import { z } from 'zod';
import { bboxSchema, guard, parse, publicJson } from '@/lib/api/http';
import { getPois } from '@/lib/providers/registry';

export const maxDuration = 30;

export async function GET(req: Request) {
  const q = parse(z.object({ bbox: bboxSchema }), Object.fromEntries(new URL(req.url).searchParams));
  if (!q.ok) return q.response;
  return guard(async () => {
    const r = await getPois(q.data.bbox);
    return publicJson(r, r.sources.every((s) => s.ok) ? 86_400 : 30);
  });
}
