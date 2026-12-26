import { NextResponse } from 'next/server';
import { parse } from '@/lib/api/http';
import { withStore } from '@/lib/api/sync';
import { syncSchema } from '@/lib/sync/schema';

/** Recebe em lote o que o aparelho acumulou offline. */
export const POST = (req: Request) =>
  withStore(req, async (repo, userId, body) => {
    const p = parse(syncSchema, body);
    if (!p.ok) return p.response;
    for (const a of p.data.activities) await repo.saveActivity(userId, a);
    if (p.data.markers.length) await repo.saveMarkers(userId, p.data.markers);
    return NextResponse.json({ ok: true, activities: p.data.activities.length, markers: p.data.markers.length });
  });
