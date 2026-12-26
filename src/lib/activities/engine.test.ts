import { describe, expect, it } from 'vitest';
import type { Activity, ActivityPoint, GpsFix } from '@/types';
import { activeMs, createActivity, finishActivity, ingestFix, pauseActivity, resumeActivity } from './engine';

const M = 1 / 111_195; // 1 metro em graus de latitude
const T0 = 1_700_000_000_000;
const fix = (meters: number, sec: number, o: Partial<GpsFix> = {}): GpsFix => ({
  lat: 42.5 + meters * M, lon: 2.4, accuracy: 5, altitude: null, altitudeAccuracy: null, speed: null, heading: null,
  timestamp: T0 + sec * 1000, ...o,
});
const start = () => createActivity({ id: 'a1234567', name: 't', trailId: null, regionIds: [], now: T0 });

function run(fixes: GpsFix[], a: Activity = start()) {
  const points: ActivityPoint[] = [];
  let jumps = 0;
  for (const f of fixes) {
    const r = ingestFix(a, points.at(-1) ?? null, f, { consecutiveJumps: jumps });
    jumps = r.rejected === 'jump' ? jumps + 1 : 0;
    a = r.activity;
    if (r.point) points.push(r.point);
  }
  return { a, points };
}

describe('registro da caminhada', () => {
  it('soma a distância percorrida', () => {
    const { a, points } = run(Array.from({ length: 101 }, (_, i) => fix(i * 10, i * 8)));
    expect(points).toHaveLength(101);
    expect(a.distanceM).toBeCloseTo(1000, 0);
  });
  it('parado, a oscilação do GPS não vira distância', () => {
    const { a } = run(Array.from({ length: 300 }, (_, i) => fix(3 * Math.sin(i), i * 2, { accuracy: 8 })));
    expect(a.distanceM).toBe(0);
  });
  it('ignora um salto isolado, mas aceita a nova posição se ela persistir', () => {
    const one = run([fix(0, 0), fix(10, 8), fix(5000, 10), fix(20, 16)]);
    expect(one.a.distanceM).toBeCloseTo(20, 0);
    const persistent = run([fix(0, 0), ...[2, 4, 6, 8].map((s) => fix(5000 + s * 8, s))]);
    expect(persistent.points.at(-1)?.gap).toBe('signal');
  });
  it('recusa leitura muito imprecisa', () => {
    expect(run([fix(0, 0), fix(50, 30, { accuracy: 180 })]).points).toHaveLength(1);
  });
  it('marca a lacuna quando o sinal some', () => {
    const { points } = run([fix(0, 0), fix(10, 8), fix(400, 400)]);
    expect(points.at(-1)?.gap).toBe('signal');
  });
  it('pausa não conta tempo nem deslocamento', () => {
    let { a } = run([fix(0, 0), fix(10, 10)]);
    const last = { ...fix(10, 10), activityId: a.id, seq: 1 };
    a = pauseActivity(a, T0 + 20_000);
    expect(ingestFix(a, last, fix(300, 60)).rejected).toBe('inactive');
    a = resumeActivity(a, T0 + 120_000);
    const r = ingestFix(a, last, fix(300, 125), { resumed: true });
    expect(r.point?.gap).toBe('paused');
    expect(r.activity.distanceM).toBeCloseTo(10, 0);
    expect(activeMs(finishActivity(r.activity, T0 + 130_000), T0 + 999_000)).toBe(30_000);
  });
  it('mede subida e descida sem contar ruído', () => {
    const alt = (i: number) => (i <= 100 ? 500 + i * 3 : 800 - (i - 100) * 3) + (i % 2 ? 2 : -2);
    const { a } = run(Array.from({ length: 201 }, (_, i) => fix(i * 10, i * 8, { altitude: alt(i), altitudeAccuracy: 5 })));
    expect(a.gainM).toBeGreaterThan(270);
    expect(a.gainM).toBeLessThan(310);
    expect(a.lossM).toBeGreaterThan(260);
    expect(a.lossM).toBeLessThan(310);
  });
});
