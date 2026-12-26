export type GpsQuality = 'good' | 'fair' | 'poor' | 'none';

/** Acima disto a posição ainda aparece, mas com aviso claro. */
export const POOR_ACCURACY_M = 35;
/** Sem leitura nova por este tempo, a posição na tela é tratada como antiga. */
export const STALE_FIX_MS = 30_000;

export function gpsQuality(accuracy: number | null | undefined, ageMs = 0): GpsQuality {
  if (accuracy == null || ageMs > STALE_FIX_MS) return 'none';
  if (accuracy <= 15) return 'good';
  if (accuracy <= POOR_ACCURACY_M) return 'fair';
  return 'poor';
}

export const QUALITY_LABEL: Record<GpsQuality, string> = {
  good: 'GPS bom', fair: 'GPS razoável', poor: 'GPS impreciso', none: 'Sem GPS',
};

export const GNSS_CAVEAT =
  'O GPS não é infalível. O sinal pode piorar ou sumir em cânions, mata muito densa, montanhas, túneis e áreas cercadas por grandes paredões de rocha.';
