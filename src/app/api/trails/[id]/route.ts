import { fail, guard, publicJson } from '@/lib/api/http';
import { getTrail } from '@/lib/providers/registry';

export const maxDuration = 30;

export async function GET(_req: Request, ctx: RouteContext<'/api/trails/[id]'>) {
  const { id } = await ctx.params;
  return guard(async () => {
    const trail = await getTrail(decodeURIComponent(id));
    return trail ? publicJson({ trail }, 3600) : fail(404, 'NOT_FOUND', 'Trilha não encontrada');
  });
}
