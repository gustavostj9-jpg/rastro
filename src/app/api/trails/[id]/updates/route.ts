import { fail, guard, publicJson } from '@/lib/api/http';
import { getTrailUpdates } from '@/lib/providers/registry';

export const maxDuration = 30;

/** ?since=<versão salva no aparelho>. Devolve a trilha inteira só se algo mudou. */
export async function GET(req: Request, ctx: RouteContext<'/api/trails/[id]/updates'>) {
  const { id } = await ctx.params;
  const since = new URL(req.url).searchParams.get('since');
  return guard(async () => {
    const update = await getTrailUpdates(decodeURIComponent(id), since);
    return update ? publicJson(update, 900) : fail(404, 'NOT_FOUND', 'Trilha não encontrada');
  });
}
