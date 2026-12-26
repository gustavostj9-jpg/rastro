import { NextResponse } from 'next/server';
import { parse } from '@/lib/api/http';
import { withStore } from '@/lib/api/sync';
import { activityUploadSchema } from '@/lib/sync/schema';

/** Envia uma atividade finalizada (ou um lote dos seus pontos). */
export const POST = (req: Request) =>
  withStore(req, async (repo, userId, body) => {
    const p = parse(activityUploadSchema, body);
    if (!p.ok) return p.response;
    await repo.saveActivity(userId, p.data);
    return NextResponse.json({ ok: true, id: p.data.activity.id, points: p.data.points.length }, { status: 201 });
  });
