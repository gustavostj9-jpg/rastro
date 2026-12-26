import type { Vigilance } from './types';

export interface VigilanceRow { phenomenon: string; color_id: number; begin_time: string; end_time: string; product_datetime: string }

/** Boletim sai duas vezes ao dia. Mais velho que isto não é aviso, é arquivo. */
const MAX_AGE_MS = 26 * 3600_000;
const PT: Record<string, string> = {
  vent: 'Vento violento', pluie: 'Chuva e inundação', orages: 'Trovoadas', crues: 'Cheias', 'neige / verglas': 'Neve e gelo',
  canicule: 'Onda de calor', 'grand froid': 'Frio intenso', avalanches: 'Avalanches', 'vagues submersion': 'Ondas e inundação costeira',
};
const LEVEL = { 2: 'yellow', 3: 'orange', 4: 'red' } as const;

/** A cópia pública às vezes para de atualizar. Boletim velho é descartado: silêncio é melhor que “tudo verde” falso. */
export function readVigilance(rows: VigilanceRow[], department: string, now = Date.now()): Vigilance | null {
  const issued = rows[0]?.product_datetime;
  if (!issued || now - Date.parse(issued) > MAX_AGE_MS) return null;
  const alerts = rows.flatMap((r) => {
    const level = LEVEL[r.color_id as 2 | 3 | 4];
    return level && Date.parse(r.end_time) > now ? [{ phenomenon: PT[r.phenomenon] ?? r.phenomenon, level, from: r.begin_time, to: r.end_time }] : [];
  });
  return { department, issuedAt: issued, alerts };
}
