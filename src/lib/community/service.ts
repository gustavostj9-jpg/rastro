import { create } from 'zustand';
import { db } from '@/lib/offline/db';
import { enqueue } from '@/lib/sync/queue';
import type { DraftReport, TrailReport } from './types';

interface CommunityState { byTrail: Record<string, { reports: TrailReport[]; savedAt: number }>; outbox: DraftReport[] }
export const useCommunity = create<CommunityState>()(() => ({ byTrail: {}, outbox: [] }));
const put = (trailId: string, reports: TrailReport[], savedAt: number) => useCommunity.setState((s) => ({ byTrail: { ...s.byTrail, [trailId]: { reports, savedAt } } }));

export const loadOutbox = async () => useCommunity.setState({ outbox: await (await db()).getAll('outbox') });

/** Salvos primeiro; a rede atualiza. */
export async function loadReports(trailId: string) {
  const saved = await db().then((d) => d.get('community', trailId)).catch(() => undefined);
  if (saved) put(trailId, saved.reports.filter((r) => Date.parse(r.expiresAt) > Date.now()), saved.savedAt);
  if (!navigator.onLine) return;
  try {
    const res = await fetch(`/api/reports?trailId=${encodeURIComponent(trailId)}`, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return;
    const { reports } = (await res.json()) as { reports: TrailReport[] };
    put(trailId, reports, Date.now());
    await (await db()).put('community', { trailId, reports, savedAt: Date.now() });
  } catch { /* fica o que estava salvo */ }
}

/** Guarda no aparelho e põe na fila: dá para avisar do meio da trilha, sem sinal. */
export async function submitReport(draft: DraftReport) {
  await (await db()).put('outbox', draft);
  await enqueue('report', draft.id);
  await loadOutbox();
}
export async function discardDraft(id: string) {
  const d = await db();
  await d.delete('outbox', id);
  await d.delete('syncQueue', `report:${id}`);
  await loadOutbox();
}
/** Usado pela sincronização. */
export async function sendDraft(draft: DraftReport): Promise<Response> {
  const form = new FormData();
  const { id, trailId, kind, note, lat, lon, createdAt } = draft;
  form.set('report', JSON.stringify({ id, trailId, kind, note, lat, lon, createdAt }));
  draft.photos.forEach((p, i) => form.append('photo', new Blob([p], { type: 'image/jpeg' }), `foto-${i}.jpg`));
  return fetch('/api/reports', { method: 'POST', body: form, signal: AbortSignal.timeout(60_000) });
}

async function act(r: TrailReport, init: RequestInit) {
  const res = await fetch(`/api/reports/${r.id}`, { ...init, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? 'Não foi possível agora.');
  await loadReports(r.trailId);
}
export const vote = (r: TrailReport, v: 'confirm' | 'flag') => act(r, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vote: v }) });
export const removeReport = (r: TrailReport) => act(r, { method: 'DELETE' });

/** Reduz a foto no aparelho: envia rápido em sinal fraco e já descarta a localização embutida. */
export async function shrinkPhoto(file: Blob): Promise<ArrayBuffer> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.75));
  if (!blob) throw new Error('Foto não pôde ser lida');
  return blob.arrayBuffer();
}
