import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { OfflinePackage, Trail } from '@/types';
import { createActivity, finishActivity, ingestFix } from '@/lib/activities/engine';
import { evaluateChecklist, regionCovers, type ChecklistFacts } from '@/lib/expedition/checklist';
import { DemoProvider } from '@/lib/providers/demo';
import { applyUpdate } from '@/lib/sync/engine';
import { findUnfinished, saveProgress } from './activityStore';
import { db } from './db';
import { auditRegion, deleteRegion, downloadRegion, planArea, planTrail, RegionInUseError, RegionTooLargeError, savedTrail } from './regions';
import { tileKey } from '@/lib/maps/tileSource';

const png = (n = 100) => { const b = new Uint8Array(n); b.set([0x89, 0x50, 0x4e, 0x47]); return b.buffer; };
const demo = new DemoProvider();
let trail: Trail, other: Trail;
const pkg = (t: Trail[], version = 'v1'): OfflinePackage => ({ schema: 1, version, generatedAt: '', trails: t, pois: [], emergencyGuideVersion: 'g', failedSources: [] });
const ok = { loadTile: async () => png() };

beforeEach(async () => {
  trail = (await demo.getTrail('demo:bosque-modelo'))!;
  other = { ...trail, id: 'demo:copia' };
  const d = await db();
  for (const s of ['tiles', 'regions', 'trails', 'pois', 'activities', 'activityPoints', 'syncQueue'] as const) await d.clear(s);
});

describe('regiões offline', () => {
  it('baixa, confere e guarda a trilha', async () => {
    const r = await downloadRegion(planTrail(trail), pkg([trail]), ok);
    expect(r.status).toBe('ready');
    expect(r.bytes).toBe(r.tiles.length * 100);
    expect((await savedTrail(trail.id))?.name).toBe(trail.name);
    expect(regionCovers(r, trail)).toBe(true);
  });
  it('resposta que falha deixa a região incompleta e o download é retomável', async () => {
    let n = 0;
    const plan = planTrail(trail);
    const r = await downloadRegion(plan, pkg([trail]), { loadTile: async () => { if (++n > 20) throw new Error('rede'); return png(); } });
    expect(r.status).toBe('incomplete');
    expect(regionCovers(r, trail)).toBe(false);
    let again = 0;
    const r2 = await downloadRegion(plan, pkg([trail]), { loadTile: async () => { again++; return png(); } });
    expect(r2.status).toBe('ready');
    expect(again).toBe(plan.tiles.length - 20);
  });
  it('atualização interrompida não tira o mapa que já existia', async () => {
    const plan = planTrail(trail);
    await downloadRegion(plan, pkg([trail]), ok);
    const r = await downloadRegion(plan, pkg([trail], 'v2'), { refresh: true, loadTile: async () => { throw new Error('rede'); } });
    expect(r.status).toBe('ready');
    expect(r.packageVersion).toBe('v1');
  });
  it('detecta mapa corrompido', async () => {
    const r = await downloadRegion(planTrail(trail), pkg([trail]), ok);
    await (await db()).put('tiles', { key: tileKey(r.tiles[3]!), data: new TextEncoder().encode('<html>erro da operadora</html>').buffer as ArrayBuffer, savedAt: 0 });
    const a = await auditRegion(r.id);
    expect(a?.status).toBe('incomplete');
    expect(await (await db()).get('tiles', tileKey(r.tiles[3]!))).toBeUndefined();
  });
  it('não apaga a região em uso; depois de finalizar, apaga', async () => {
    const r = await downloadRegion(planTrail(trail), pkg([trail]), ok);
    const a = createActivity({ id: 'atividade1', name: 'x', trailId: trail.id, regionIds: [r.id], now: 1 });
    await saveProgress(a, null);
    await expect(deleteRegion(r.id)).rejects.toBeInstanceOf(RegionInUseError);
    await saveProgress(finishActivity(a, 2), null);
    await deleteRegion(r.id);
    expect(await (await db()).count('tiles')).toBe(0);
    expect(await savedTrail(trail.id)).toBeNull();
  });
  it('apagar uma região preserva os quadrados que outra usa', async () => {
    const a = await downloadRegion(planTrail(trail), pkg([trail]), ok);
    const b = await downloadRegion(planTrail(other), pkg([other]), ok);
    await deleteRegion(a.id);
    expect((await auditRegion(b.id))?.status).toBe('ready');
  });
  it('recusa região grande demais', () => {
    expect(() => planArea('x', 'França', [-5, 42, 8, 51])).toThrow(RegionTooLargeError);
  });
});

it('recupera a atividade depois de o app fechar', async () => {
  let a = createActivity({ id: 'atividade2', name: 'x', trailId: null, regionIds: [], now: 0 });
  let last = null;
  for (let i = 0; i < 30; i++) {
    const r = ingestFix(a, last, { lat: 42 + i * 0.0002, lon: 2, accuracy: 5, altitude: null, altitudeAccuracy: null, speed: null, heading: null, timestamp: 1000 + i * 20_000 });
    a = r.activity; last = r.point ?? last;
    await saveProgress(a, r.point);
  }
  const open = await findUnfinished();
  expect(open?.points).toHaveLength(30);
  expect(open?.activity.distanceM).toBeCloseTo(a.distanceM);
  expect(open?.points[29]!.seq).toBe(29);
});

describe('atualização dos dados salvos', () => {
  const base = { trailId: 'x', changed: true, lastUpdated: null, lastChecked: '2026-12-20T00:00:00Z', warnings: [], version: 'n' };
  it('trilha em uso recebe o fechamento, mas mantém o traçado', () => {
    const next = { ...trail, geometry: { type: 'MultiLineString' as const, coordinates: [] } };
    const r = applyUpdate(trail, { ...base, status: 'closed', trail: next }, true);
    expect(r.status).toBe('closed');
    expect(r.geometry).toBe(trail.geometry);
  });
  it('falha da altimetria não apaga o desnível salvo', () => {
    const next = { ...trail, elevation: { ...trail.elevation, gainM: null, profile: [] } };
    expect(applyUpdate(trail, { ...base, status: 'open', trail: next }, false).elevation.gainM).toBe(trail.elevation.gainM);
  });
});

describe('checklist do Modo Expedição', () => {
  const now = Date.now();
  const facts = async (o: Partial<ChecklistFacts> = {}): Promise<ChecklistFacts> => {
    const region = await downloadRegion(planTrail(trail), pkg([trail]), ok);
    const real: Trail = { ...trail, source: { id: 'p', label: 'Parque', kind: 'official' }, lastChecked: new Date(now - 2 * 86_400_000).toISOString() };
    return {
      now, appCached: true, gpsError: null, trail: real, trailSaved: true, region, guideSaved: true, battery: 0.72, charging: false, freeBytes: 1e9, weather: { risks: [], fetchedAt: now },
      fix: { lat: 42, lon: 2, accuracy: 8, altitude: null, altitudeAccuracy: null, speed: null, heading: null, timestamp: now }, ...o,
    };
  };
  it('pronto só com tudo que é crítico', async () => {
    const r = evaluateChecklist(await facts());
    expect(r.ready).toBe(true);
    expect(r.items.find((i) => i.id === 'battery')!.label).toBe('Bateria 72%');
    expect(r.items.find((i) => i.id === 'data')!.label).toBe('Dados conferidos há 2 dias');
  });
  it.each<[string, Partial<ChecklistFacts>]>([
    ['sem mapa', { region: null }], ['GPS negado', { gpsError: 'Permissão negada', fix: null }], ['app não salvo', { appCached: false }],
    ['guia ausente', { guideSaved: false }], ['bateria a 8%', { battery: 0.08 }], ['sem espaço', { freeBytes: 1e6 }], ['rota não salva', { trailSaved: false }],
  ])('não fica pronto: %s', async (_n, o) => { expect(evaluateChecklist(await facts(o)).ready).toBe(false); });
  it('não fica pronto com trilha fechada ou GPS ruim', async () => {
    const f = await facts();
    expect(evaluateChecklist({ ...f, trail: { ...f.trail!, status: 'closed' } }).ready).toBe(false);
    expect(evaluateChecklist({ ...f, fix: { ...f.fix!, accuracy: 80 } }).ready).toBe(false);
  });
  it('tempo ruim avisa, mas a decisão é da pessoa', async () => {
    const r = evaluateChecklist(await facts({ weather: { fetchedAt: now, risks: [{ id: 'storm', level: 'danger', title: 'Trovoada prevista às 15:00', detail: 'x', at: null }] } }));
    expect(r.ready).toBe(true);
    expect(r.items.find((i) => i.id === 'weather')).toMatchObject({ status: 'warn', label: 'Trovoada prevista às 15:00' });
    expect(evaluateChecklist(await facts({ weather: null })).items.find((i) => i.id === 'weather')!.status).toBe('warn');
  });
  it('sem API de bateria (iPhone), avisa mas não bloqueia', async () => {
    const r = evaluateChecklist(await facts({ battery: undefined }));
    expect(r.ready).toBe(true);
    expect(r.items.find((i) => i.id === 'battery')!.status).toBe('warn');
  });
});
