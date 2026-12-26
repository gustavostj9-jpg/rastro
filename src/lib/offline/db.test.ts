import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, it, vi } from 'vitest';
import { db, DB_NAME, DB_VERSION, setMeta } from './db';

it('versão antiga do app continua gravando quando o banco já foi atualizado', async () => {
  await setMeta('teste', 'guardado');
  (await db()).close();
  // Uma versão futura atualiza o banco.
  (await openDB(DB_NAME, DB_VERSION + 1)).close();
  vi.resetModules();
  const old = await import('./db');
  expect(await old.getMeta('teste')).toBe('guardado');
  await old.setMeta('teste', 'novo');
  expect(await old.getMeta('teste')).toBe('novo');
});
