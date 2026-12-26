import { z } from 'zod';
import { GUIDE_VERSION } from '@/features/survival/content';
import { bboxSchema, fail, guard, parse, publicJson } from '@/lib/api/http';
import { bboxOf, padBBox, toLatLon } from '@/lib/geo';
import { getPois, getTrail } from '@/lib/providers/registry';
import { contentHash } from '@/lib/providers/version';
import type { OfflinePackage, Trail } from '@/types';

export const maxDuration = 45;
const schema = z.object({ trailId: z.string().max(200).optional(), bbox: bboxSchema.optional() })
  .refine((v) => !!v.trailId !== !!v.bbox, 'Informe trailId ou bbox');

/** Dados da trilha, pontos e versão do guia. Os quadrados do mapa são baixados direto da fonte pelo aparelho. */
export async function GET(req: Request) {
  const q = parse(schema, Object.fromEntries(new URL(req.url).searchParams));
  if (!q.ok) return q.response;
  return guard(async () => {
    let trails: Trail[] = [];
    let bbox = q.data.bbox;
    if (q.data.trailId) {
      const trail = await getTrail(q.data.trailId);
      if (!trail) return fail(404, 'NOT_FOUND', 'Trilha não encontrada');
      trails = [trail];
      bbox = padBBox(bboxOf(trail.geometry.coordinates.flat().map(toLatLon)), 1500);
    }
    const { pois, sources } = await getPois(bbox!);
    const failedSources = sources.filter((s) => !s.ok).map((s) => s.label);
    const pkg: OfflinePackage = {
      schema: 1,
      version: contentHash([trails.map((t) => t.version), pois.map((p) => [p.id, p.position, p.note]), GUIDE_VERSION]),
      generatedAt: new Date().toISOString(), trails, pois, emergencyGuideVersion: GUIDE_VERSION, failedSources,
    };
    return publicJson(pkg, failedSources.length ? 30 : 3600);
  });
}
