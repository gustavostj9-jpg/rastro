import { describe, expect, it } from 'vitest';
import type { Activity, ActivityPoint } from '@/types';
import { createActivity } from '@/lib/activities/engine';
import { DemoProvider } from '@/lib/providers/demo';
import { achievements, justEarned, records, totals, trailCompleted } from './index';

const D = 86_400_000;
const hike = (day: number, o: Partial<Activity> = {}): Activity => ({
  ...createActivity({ id: `a${day}`, name: `Dia ${day}`, trailId: null, regionIds: [], now: Date.UTC(2026, 0, 1) + day * D }), status: 'finished', endedAt: Date.UTC(2026, 0, 1) + day * D + 3 * 3600_000, distanceM: 5000, gainM: 200, ...o,
});
const get = (l: Activity[], id: string) => achievements(l).find((a) => a.id === id)!;

describe('conquistas', () => {
  it('data é a da caminhada que cruzou a meta', () => {
    const l = Array.from({ length: 12 }, (_, i) => hike(i));
    expect(get(l, 'sum-50')).toMatchObject({ progress: 50_000, earnedAt: l[9]!.endedAt });
    expect(get(l.slice(0, 9), 'sum-50').earnedAt).toBeNull();
  });
  it('a mesma trilha conta uma vez', () => {
    const l = [0, 1, 2].map((d) => hike(d, { trailId: 'x', trailCompleted: true }));
    expect(get(l, 'trail-5').progress).toBe(1);
    expect(totals(l).trails).toBe(1);
  });
  it('testes curtos e trilhas fictícias não contam', () => {
    const l = [hike(0, { distanceM: 80 }), hike(1, { trailMeta: { sourceKind: 'demo', difficulty: 'easy', distanceM: 1 } })];
    expect(totals(l).hikes).toBe(0);
    expect(records(l)).toEqual([]);
  });
  it('recordes e novidades', () => {
    const l = [hike(0), hike(1, { distanceM: 12_000 }), hike(2, { maxAltitudeM: 2784 })];
    expect(records(l).map((r) => [r.label, r.activity.id])).toContainEqual(['Maior distância', 'a1']);
    expect(justEarned(l.slice(0, 1), l.slice(0, 2)).map((a) => a.id)).toEqual(['day-10']);
    expect(justEarned(l.slice(0, 2), l).map((a) => a.id)).toEqual(['alt-2000']);
    expect(justEarned([], []).length).toBe(0);
  });
  it('trilha completa exige percorrer a maior parte', async () => {
    const t = (await new DemoProvider().getTrail('demo:bosque-modelo'))!;
    const pts = t.geometry.coordinates[0]!.map((p, i) => ({ lon: p[0], lat: p[1] + 0.0001, seq: i }) as ActivityPoint);
    expect(trailCompleted(t, pts)).toBe(true);
    expect(trailCompleted(t, pts.slice(0, pts.length / 2))).toBe(false);
  });
});
