import { create } from 'zustand';
import type { Activity, Trail, TrailUpdate } from '@/types';
import { useAccount } from '@/lib/account/store';
import { api, ApiError } from '@/lib/api/client';
import { loadOutbox, loadReports, sendDraft } from '@/lib/community/service';
import { getPoints } from '@/lib/offline/activityStore';
import { db, getMeta, setMeta } from '@/lib/offline/db';
import { useSession } from '@/lib/session/store';
import { backoffMs } from './queue';
import { MAX_POINTS_PER_BATCH } from './schema';

export interface SyncState {
  running: boolean;
  lastSuccessAt: number | null;
  /** null = sem problema. */
  error: string | null;
  pending: number;
  /** O servidor não tem onde guardar atividades: não é falha, é configuração. */
  uploadsUnavailable: boolean;
  /** Trilhas salvas que a fonte passou a informar como fechadas. */
  closed: string[];
}
export const useSync = create<SyncState>()(() => ({
  running: false, lastSuccessAt: null, error: null, pending: 0, uploadsUnavailable: false, closed: [],
}));

const MIN_INTERVAL_MS = 15 * 60_000;

/** Junta a novidade ao que está salvo sem perder o que a fonte deixou de mandar desta vez. */
export function applyUpdate(saved: Trail, update: TrailUpdate, inUse: boolean): Trail {
  const status = { status: update.status, warnings: update.warnings, lastUpdated: update.lastUpdated, lastChecked: update.lastChecked };
  // Trilha em uso: avisos entram na hora, mas o traçado não muda sob os pés de quem está andando.
  if (!update.trail || inUse) return { ...saved, ...status };
  const lostElevation = update.trail.elevation.gainM == null && saved.elevation.gainM != null
    && Math.abs(update.trail.distanceM - saved.distanceM) < 50;
  // O serviço de nomes falhou desta vez: não trocar um nome bom pelo provisório.
  const lostName = update.trail.unnamed && update.trail.name.startsWith('Trilha sem nome');
  return {
    ...update.trail,
    ...(lostElevation ? { elevation: saved.elevation, durationMin: saved.durationMin } : {}),
    ...(lostName ? { name: saved.name } : {}),
  };
}

async function pullUpdates(): Promise<{ failed: number; closed: string[] }> {
  const d = await db();
  let failed = 0;
  const closed: string[] = [];
  for (const row of await d.getAll('trails')) {
    let trail = row.trail;
    try {
      const update = await api.trailUpdates(trail.id, trail.version);
      const active = useSession.getState();
      const inUse = active.trail?.id === trail.id;
      trail = applyUpdate(trail, update, inUse);
      // Só regrava se ainda existir: a pessoa pode ter apagado a região enquanto buscávamos.
      const tx = d.transaction('trails', 'readwrite');
      if (await tx.store.get(row.id)) await tx.store.put({ ...row, trail, savedAt: Date.now() });
      await tx.done;
      if (inUse) useSession.setState({ trail });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) failed++;
    }
    if (trail.status === 'closed') closed.push(trail.name);
  }
  return { failed, closed };
}

async function pushActivity(a: Activity) {
  const points = await getPoints(a.id);
  const { id, trailId, name, startedAt, endedAt, distanceM, gainM, lossM, pausedMs, maxAltitudeM, trailCompleted, usedReturn, checklistReady, trailMeta } = a;
  const activity = { id, trailId, name, status: 'finished' as const, startedAt, endedAt: endedAt!, distanceM, gainM, lossM, pausedMs, maxAltitudeM, trailCompleted, usedReturn, checklistReady, trailMeta, pointCount: points.length };
  for (let i = 0; i === 0 || i < points.length; i += MAX_POINTS_PER_BATCH)
    await api.sync({ activities: [{ activity, points: points.slice(i, i + MAX_POINTS_PER_BATCH) }], markers: [] });
}

async function pushQueue(): Promise<{ failed: number; unavailable: boolean }> {
  const d = await db();
  const now = Date.now();
  let failed = 0;
  const jobs = (await d.getAll('syncQueue')).filter((j) => j.nextAttemptAt <= now);
  if (jobs.length && !useAccount.getState().user) return { failed, unavailable: true };
  const backup = useSession.getState().prefs.cloudBackup;
  for (const job of jobs) {
    // Copiar caminhadas é escolha da pessoa: desligou, sai da fila.
    if (job.kind !== 'report' && !backup) { await d.delete('syncQueue', job.id); continue; }
    try {
      if (job.kind === 'activity') {
        const a = await d.get('activities', job.refId);
        if (a?.status === 'finished') { await pushActivity(a); await d.put('activities', { ...a, syncedAt: Date.now() }); }
      } else if (job.kind === 'report') {
        const draft = await d.get('outbox', job.refId);
        if (draft) {
          const res = await sendDraft(draft);
          if (!res.ok) {
            const err = (await res.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
            throw new ApiError(res.status, err?.error?.code ?? 'HTTP', err?.error?.message ?? `Erro ${res.status}`);
          }
          await d.delete('outbox', draft.id);
          await loadOutbox();
          void loadReports(draft.trailId);
        }
      } else {
        const m = await d.get('markers', job.refId);
        if (m) await api.sync({ activities: [], markers: [m] });
      }
      await d.delete('syncQueue', job.id);
    } catch (e) {
      // Sem armazenamento ou sem login no servidor: para aqui, sem gastar tentativas.
      if (e instanceof ApiError && (e.code === 'SYNC_NOT_CONFIGURED' || e.status === 401)) return { failed, unavailable: true };
      failed++;
      await d.put('syncQueue', { ...job, attempts: job.attempts + 1, nextAttemptAt: now + backoffMs(job.attempts), lastError: String(e) });
    }
  }
  return { failed, unavailable: false };
}

export async function syncNow(force = false): Promise<void> {
  const s = useSync.getState();
  if (s.running) return;
  if (!navigator.onLine) {
    if (force) useSync.setState({ error: 'Sem internet agora. Os dados salvos continuam valendo.' });
    return;
  }
  const last = Number((await getMeta('lastSync').catch(() => null)) ?? 0);
  if (!force && Date.now() - last < MIN_INTERVAL_MS) {
    useSync.setState({ lastSuccessAt: last || null });
    return;
  }
  useSync.setState({ running: true, error: null });
  try {
    const pull = await pullUpdates();
    const push = await pushQueue();
    const pending = await (await db()).count('syncQueue');
    const ok = pull.failed === 0;
    const at = Date.now();
    if (ok) await setMeta('lastSync', at);
    useSync.setState({
      pending, uploadsUnavailable: push.unavailable, closed: pull.closed,
      lastSuccessAt: ok ? at : last || null,
      error: !ok ? 'Não deu para verificar todas as trilhas. Tentaremos de novo.' : push.failed ? 'Alguns itens não foram enviados. Tentaremos de novo.' : null,
    });
  } catch (e) {
    console.error('[sync]', e);
    useSync.setState({ error: 'A sincronização falhou. Seus dados continuam no aparelho.' });
  } finally {
    useSync.setState({ running: false });
  }
}

let started = false;
export function startSync() {
  if (started) return;
  started = true;
  void (async () => {
    const last = Number((await getMeta('lastSync').catch(() => null)) ?? 0);
    const pending = await db().then((d) => d.count('syncQueue')).catch(() => 0);
    useSync.setState({ lastSuccessAt: last || null, pending });
    void syncNow();
  })();
  window.addEventListener('online', () => void syncNow(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void syncNow(); });
  setInterval(() => void syncNow(), MIN_INTERVAL_MS);
}
