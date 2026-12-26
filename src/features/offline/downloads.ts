import { create } from 'zustand';
import type { BBox, OfflineRegion, Trail } from '@/types';
import { api } from '@/lib/api/client';

import { requestPersistence, storageInfo, type StorageInfo } from '@/lib/offline/db';
import { downloadRegion, listRegions, outsideCoverage, planArea, planTrail, savedTrail, type RegionPlan } from '@/lib/offline/regions';
import { useSession } from '@/lib/session/store';
import { setDetail } from '@/features/trails/store';

export interface Job { id: string; name: string; done: number; total: number; bytes: number; error: string | null }
interface DownloadsState { regions: OfflineRegion[] | null; job: Job | null; storage: StorageInfo | null; lastError: string | null }
export const useDownloads = create<DownloadsState>()(() => ({ regions: null, job: null, storage: null, lastError: null }));

let abort: AbortController | null = null;

export async function refreshRegions() {
  try {
    const [regions, storage] = await Promise.all([listRegions(), storageInfo()]);
    // “Baixando” sem download em curso = o app foi fechado no meio.
    const busy = useDownloads.getState().job?.id;
    useDownloads.setState({ storage, regions: regions.map((r) => (r.status === 'downloading' && r.id !== busy ? { ...r, status: 'incomplete' as const } : r)) });
  } catch { useDownloads.setState({ regions: [] }); }
}

async function run(plan: RegionPlan, target: { trailId: string } | { bbox: BBox }, refresh: boolean) {
  if (useDownloads.getState().job) return;
  if (outsideCoverage(plan.bbox)) { useDownloads.setState({ lastError: 'O mapa atual cobre só a França. Configure outra fonte de mapa para esta região.' }); return; }
  const info = await storageInfo();
  if (info && info.free < plan.estimatedBytes * 1.2) { useDownloads.setState({ lastError: 'Não há espaço suficiente no aparelho para este mapa.' }); return; }
  abort = new AbortController();
  useDownloads.setState({ lastError: null, job: { id: plan.id, name: plan.name, done: 0, total: plan.tiles.length, bytes: 0, error: null } });
  void requestPersistence();
  let painted = 0;
  try {
    const pkg = await api.offlinePackage(target);
    const region = await downloadRegion(plan, pkg, {
      signal: abort.signal, refresh,
      onProgress: (done, total, bytes) => {
        if (Date.now() - painted < 200 && done < total) return;
        painted = Date.now();
        useDownloads.setState((s) => (s.job ? { job: { ...s.job, done, total, bytes } } : {}));
      },
    });
    for (const t of pkg.trails) setDetail(t);
    if (region.status !== 'ready' && !abort.signal.aborted) useDownloads.setState({ lastError: 'O download ficou incompleto. Toque em “Continuar” para baixar o que falta.' });
    if (pkg.failedSources.length) useDownloads.setState({ lastError: `Mapa salvo, mas ${pkg.failedSources.join(', ')} não respondeu: pontos de interesse podem faltar.` });
    // Baixou durante a caminhada: a região passa a ser protegida já.
    const a = useSession.getState().activity;
    if (a && region.trailIds.includes(a.trailId ?? '') && !a.regionIds.includes(region.id))
      useSession.setState({ activity: { ...a, regionIds: [...a.regionIds, region.id] } });
  } catch (e) {
    console.error('[download]', e);
    if (!abort.signal.aborted) useDownloads.setState({ lastError: navigator.onLine ? 'O download falhou. O que já estava salvo continua no aparelho.' : 'Sem internet. Conecte-se para baixar.' });
  } finally {
    abort = null;
    useDownloads.setState({ job: null });
    await refreshRegions();
  }
}

export const cancelDownload = () => abort?.abort();
const message = (e: unknown) => (e instanceof Error ? e.message : 'Falhou');

export async function downloadTrail(trail: Trail, refresh = false) {
  try { await run(planTrail(trail), { trailId: trail.id }, refresh); } catch (e) { useDownloads.setState({ lastError: message(e) }); }
}
export async function downloadArea(name: string, bbox: BBox, id = `area:${crypto.randomUUID()}`, refresh = false) {
  try { await run(planArea(id, name, bbox), { bbox }, refresh); } catch (e) { useDownloads.setState({ lastError: message(e) }); }
}
/** Continua (refresh=false) ou atualiza (refresh=true) uma região da lista. */
export async function redownload(r: OfflineRegion, refresh: boolean) {
  if (r.kind === 'area') return downloadArea(r.name, r.bbox, r.id, refresh);
  const trail = await savedTrail(r.trailIds[0]!);
  if (trail) return downloadTrail(trail, refresh);
  useDownloads.setState({ lastError: 'Abra a trilha de novo para baixar.' });
}
