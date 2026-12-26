import type { Position, Trail } from '@/types';
import { withVersion } from './version';

/**
 * Nome para trilhas que a fonte publica sem nome, a partir do município do início e do fim.
 * Serviço oficial e sem chave (geo.api.gouv.fr), só França. Fora dela, ou se falhar, fica o nome provisório.
 */
export type PlaceLookup = (p: Position, signal: AbortSignal) => Promise<string | null>;

export const franceCommune: PlaceLookup = async ([lon, lat], signal) => {
  // ~100 m: município não muda por tão pouco, e o cache rende mais.
  const res = await fetch(`https://geo.api.gouv.fr/communes?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}&fields=nom&format=json`, {
    signal, next: { revalidate: 30 * 86400 },
  });
  if (!res.ok) return null;
  return ((await res.json()) as { nom?: string }[])[0]?.nom ?? null;
};

export function describeRoute(from: string | null, to: string | null): string | null {
  if (from && to && from !== to) return `De ${from} a ${to}`;
  return from ?? to ? `Trilha em ${from ?? to}` : null;
}

/** Nunca lança erro nem atrasa a busca além do prazo: o nome é conforto, a trilha é o essencial. */
export async function nameTrails(trails: Trail[], lookup: PlaceLookup = franceCommune, budgetMs = 4000): Promise<Trail[]> {
  const signal = AbortSignal.timeout(budgetMs);
  const out = [...trails];
  const todo = trails.flatMap((t, i) => (t.unnamed ? [i] : []));
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let i; (i = todo.shift()) !== undefined && !signal.aborted; ) {
      const { version: _old, ...t } = trails[i]!;
      void _old;
      try {
        const [from, to] = await Promise.all([lookup(t.start, signal), lookup(t.end, signal)]);
        const name = describeRoute(from, to);
        if (name) out[i] = withVersion({ ...t, name, region: t.region || (from ?? to ?? '') });
      } catch { /* fica o nome provisório */ }
    }
  }));
  return out;
}
