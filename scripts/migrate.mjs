// Cria as tabelas que faltam. Sem banco configurado, não faz nada: contas e avisos ficam desligados.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.log('banco: não configurado (contas, avisos e fotos ficam desligados)');
} else {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    // Dois builds ao mesmo tempo esperam a vez.
    await client.query('select pg_advisory_lock(728311)');
    await client.query(await readFile(fileURLToPath(new URL('../db/schema.sql', import.meta.url)), 'utf8'));
    console.log('banco: tabelas prontas');
  } finally { await client.end(); }
}
