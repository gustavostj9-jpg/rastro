import type { Activity, ActivityPoint, Trail } from '@/types';
import { overlap } from '@/lib/geo';

/**
 * Conquistas calculadas só com o que está no aparelho.
 * Premiam distância, variedade e bons hábitos. De propósito, nada premia velocidade, noite ou mau tempo.
 */
export interface Achievement {
  id: string;
  title: string;
  detail: string;
  progress: number;
  goal: number;
  unit: 'km' | 'm' | '';
  /** Quando foi alcançada. */
  earnedAt: number | null;
}
export interface HikeRecord { label: string; value: number; unit: 'm' | 'ms'; activity: Activity }

/** Caminhada de verdade: registros curtíssimos são testes. */
const counts = (a: Activity) => a.status === 'finished' && a.distanceM >= 500 && a.trailMeta?.sourceKind !== 'demo';
const moving = (a: Activity) => Math.max(0, (a.endedAt ?? a.startedAt) - a.startedAt - a.pausedMs);

export function trailCompleted(trail: Trail, points: ActivityPoint[]): boolean {
  if (points.length < 10) return false;
  return overlap(trail.geometry.coordinates, [points.map((p): [number, number] => [p.lon, p.lat])], 60, 40) >= 0.8;
}

export function records(all: Activity[]): HikeRecord[] {
  const list = all.filter(counts);
  const best = (label: string, unit: HikeRecord['unit'], of: (a: Activity) => number): HikeRecord[] => {
    const top = list.reduce<Activity | null>((m, a) => (!m || of(a) > of(m) ? a : m), null);
    return top && of(top) > 0 ? [{ label, unit, value: of(top), activity: top }] : [];
  };
  return [
    ...best('Maior distância', 'm', (a) => a.distanceM), ...best('Maior subida', 'm', (a) => a.gainM),
    ...best('Mais tempo andando', 'ms', moving), ...best('Ponto mais alto', 'm', (a) => a.maxAltitudeM ?? 0),
  ];
}

export function totals(all: Activity[]) {
  const list = all.filter(counts);
  return {
    hikes: list.length, distanceM: list.reduce((s, a) => s + a.distanceM, 0), gainM: list.reduce((s, a) => s + a.gainM, 0),
    trails: new Set(list.filter((a) => a.trailCompleted).map((a) => a.trailId)).size,
  };
}

export function achievements(all: Activity[]): Achievement[] {
  const list = all.filter(counts).sort((a, b) => a.startedAt - b.startedAt);
  const out: Achievement[] = [];
  /** Soma ao longo do tempo; a data é a da caminhada que cruzou a meta. */
  const running = (id: string, title: string, detail: string, goal: number, unit: Achievement['unit'], add: (a: Activity, seen: Set<string>) => number) => {
    const seen = new Set<string>();
    let sum = 0, earnedAt: number | null = null;
    for (const a of list) { sum += add(a, seen); if (earnedAt == null && sum >= goal) earnedAt = a.endedAt; }
    out.push({ id, title, detail, goal, unit, progress: Math.min(sum, goal), earnedAt });
  };
  /** Melhor marca numa única caminhada. */
  const single = (id: string, title: string, detail: string, goal: number, unit: Achievement['unit'], of: (a: Activity) => number) => {
    const hit = list.find((a) => of(a) >= goal);
    out.push({ id, title, detail, goal, unit, progress: Math.min(goal, Math.max(0, ...list.map(of))), earnedAt: hit?.endedAt ?? null });
  };
  const completed = (a: Activity, seen: Set<string>) => {
    if (!a.trailCompleted || !a.trailId || seen.has(a.trailId)) return 0;
    seen.add(a.trailId);
    return 1;
  };
  running('first', 'Primeiro rastro', 'Grave sua primeira caminhada', 1, '', () => 1);
  running('trail-1', 'Trilha completa', 'Percorra uma trilha inteira', 1, '', completed);
  running('trail-5', 'Cinco trilhas', 'Complete 5 trilhas diferentes', 5, '', completed);
  running('trail-15', 'Conhecedor da região', 'Complete 15 trilhas diferentes', 15, '', completed);
  running('ready', 'Mochila pronta', 'Saia 3 vezes com a checagem do Modo Expedição completa', 3, '', (a) => (a.checklistReady ? 1 : 0));
  running('back', 'Fio de Ariadne', 'Use “Voltar ao início” numa caminhada', 1, '', (a) => (a.usedReturn ? 1 : 0));
  single('day-10', '10 km de uma vez', 'Caminhe 10 km numa saída', 10_000, 'km', (a) => a.distanceM);
  single('day-20', '20 km de uma vez', 'Caminhe 20 km numa saída', 20_000, 'km', (a) => a.distanceM);
  single('climb-500', '500 m de subida', 'Suba 500 m numa saída', 500, 'm', (a) => a.gainM);
  single('climb-1000', '1000 m de subida', 'Suba 1000 m numa saída', 1000, 'm', (a) => a.gainM);
  single('alt-2000', 'Acima de 2000 m', 'Chegue a 2000 m de altitude', 2000, 'm', (a) => a.maxAltitudeM ?? 0);
  running('sum-50', '50 km no total', 'Some 50 km caminhados', 50_000, 'km', (a) => a.distanceM);
  running('sum-200', '200 km no total', 'Some 200 km caminhados', 200_000, 'km', (a) => a.distanceM);
  running('sum-everest', 'Um Everest', 'Some 8849 m de subida', 8849, 'm', (a) => a.gainM);
  running('months', 'Todas as estações', 'Caminhe em 4 estações diferentes', 4, '', (a, seen) => {
    const season = String(Math.floor(((new Date(a.startedAt).getMonth() + 1) % 12) / 3));
    if (seen.has(season)) return 0;
    seen.add(season);
    return 1;
  });
  return out;
}

/** O que esta caminhada acabou de conquistar. */
export function justEarned(before: Activity[], after: Activity[]): Achievement[] {
  const had = new Set(achievements(before).filter((a) => a.earnedAt != null).map((a) => a.id));
  return achievements(after).filter((a) => a.earnedAt != null && !had.has(a.id));
}
