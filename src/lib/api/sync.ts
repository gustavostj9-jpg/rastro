import 'server-only';
import { currentUserId, repository, type SyncRepository } from '@/lib/sync/repository';
import { fail } from './http';

/** Verificações comuns às rotas que gravam dados pessoais. */
export async function withStore(
  req: Request, run: (repo: SyncRepository, userId: string, body: unknown) => Promise<Response>,
): Promise<Response> {
  const repo = repository();
  if (!repo) return fail(503, 'SYNC_NOT_CONFIGURED', 'Este servidor ainda não guarda atividades. Elas continuam salvas no aparelho.');
  const userId = await currentUserId(req);
  if (!userId) return fail(401, 'UNAUTHENTICATED', 'Entre na sua conta para sincronizar.');
  let body: unknown;
  try { body = await req.json(); } catch { return fail(400, 'BAD_REQUEST', 'JSON inválido'); }
  return run(repo, userId, body);
}
