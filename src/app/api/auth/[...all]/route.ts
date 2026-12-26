import { fail } from '@/lib/api/http';
import { auth } from '@/lib/server/auth';
import { hasDatabase } from '@/lib/server/db';

const handle = (req: Request) => (hasDatabase() ? auth().handler(req) : fail(503, 'ACCOUNTS_NOT_CONFIGURED', 'Este servidor ainda não tem contas.'));
export const GET = handle;
export const POST = handle;
