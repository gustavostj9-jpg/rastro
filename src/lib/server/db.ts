import 'server-only';
import { Pool } from 'pg';

const url = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
export const hasDatabase = () => url() !== '';

const holder = globalThis as unknown as { rastroPool?: Pool };
/** Um pool por instância. Poucas conexões: em servidor sem estado, muitas instâncias dividem o mesmo banco. */
export function pool(): Pool {
  if (!hasDatabase()) throw new Error('Banco de dados não configurado');
  return (holder.rastroPool ??= new Pool({ connectionString: url(), max: 5, idleTimeoutMillis: 20_000, connectionTimeoutMillis: 8000 }));
}
export async function query<T extends object>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}
