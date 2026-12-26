import type { Activity, GpsFix, MarkerKind, Preferences, Trail, UserMarker } from '@/types';
import { toLatLon } from '@/lib/geo';
import { cardinal } from '@/lib/geo';
import { fmtMeters } from '@/lib/geo/format';
import { createActivity, finishActivity, ingestFix, pauseActivity, resumeActivity } from '@/lib/activities/engine';
import { BrowserGpsSource, type GpsSource } from '@/lib/gps/source';
import { armAlerts, raiseAlert } from '@/lib/navigation/alerts';
import { buildReturnPath, guideReturn } from '@/lib/navigation/backtrack';
import { checkRoute, initialOffRoute } from '@/lib/navigation/offRoute';
import { trailProgress } from '@/lib/navigation/progress';
import { justEarned, trailCompleted, type Achievement } from '@/lib/achievements';
import { deleteMarker, findUnfinished, listActivities, listMarkers, saveMarker, saveProgress } from '@/lib/offline/activityStore';
import { db, requestPersistence } from '@/lib/offline/db';
import { loadPreferences, persistPreferences } from '@/lib/offline/preferences';
import { listRegions, savedTrail } from '@/lib/offline/regions';
import { enqueue } from '@/lib/sync/queue';
import { useSession } from './store';

const get = useSession.getState;
const set = useSession.setState;
const uid = () => crypto.randomUUID();

let source: GpsSource = new BrowserGpsSource();
/** Troca a fonte de GPS (app nativo, simulação). */
export const setGpsSource = (s: GpsSource) => { source = s; };

let stopWatch: (() => void) | null = null;
let wakeLock: WakeLockSentinel | null = null;
let releaseLock: (() => void) | null = null;
let jumps = 0;
/** O próximo ponto vem depois de uma pausa: a reta até ele não é caminho percorrido. */
let afterPause = false;

// ---------- Gravação no aparelho ----------

/** Fila única: os pontos chegam ao banco na ordem em que foram lidos. */
let writes: Promise<void> = Promise.resolve();
function persist(activity: Activity, point: Parameters<typeof saveProgress>[1] = null) {
  writes = writes.then(() => saveProgress(activity, point)).then(
    () => { if (get().storageError) set({ storageError: null }); },
    (e: unknown) => {
      console.error('[gravação]', e);
      set({ storageError: 'Não foi possível salvar o trajeto. Libere espaço no telefone. O registro continua só na memória.' });
    },
  );
  return writes;
}

// ---------- GPS ----------

export function enableGps() {
  if (stopWatch) return;
  set({ gpsOn: true, gpsError: null });
  stopWatch = source.watch(onFix, (code) => {
    set({ gpsError: code });
    // Permissão negada não se resolve sozinha; os outros erros continuam tentando.
    if (code === 'denied' || code === 'unsupported') stopGps();
  });
}
function stopGps() { stopWatch?.(); stopWatch = null; set({ gpsOn: false }); }
export function restartGps() { stopWatch?.(); stopWatch = null; enableGps(); }

function onFix(fix: GpsFix) {
  set({ fix, gpsError: null });
  const s = get();
  if (!s.activity || s.activity.status === 'finished' || s.lockedByOtherTab) return;

  if (s.activity.status === 'recording') {
    const last = s.points[s.points.length - 1] ?? null;
    const r = ingestFix(s.activity, last, fix, { resumed: afterPause, consecutiveJumps: jumps });
    jumps = r.rejected === 'jump' ? jumps + 1 : 0;
    if (r.point) {
      afterPause = false;
      set({ activity: r.activity, points: [...s.points, r.point] });
      void persist(r.activity, r.point);
    }
  }
  navigate(fix);
}

function navigate(fix: GpsFix) {
  const s = get();
  const { tolerance, soundAlerts } = s.prefs;
  // Posição imprecisa demais: melhor calar do que orientar errado.
  if (fix.accuracy > 100) return;

  if (s.returnPath) {
    const guidance = guideReturn(s.returnPath, fix, s.guidance?.progressM ?? 0);
    set({ guidance });
    if (guidance?.arrived) return;
  }
  const lines = s.returnPath ? [s.returnPath.line] : s.trail?.geometry.coordinates.map((l) => l.map(toLatLon));
  if (!lines?.length || !lines[0]!.length) return;
  if (!s.returnPath) set({ trailProgressM: trailProgress(lines, fix, s.trailProgressM, tolerance) });

  const reading = checkRoute(s.routeMemory, lines, fix, tolerance, Date.now());
  if (!reading) return;
  set({ routeMemory: reading.memory, route: reading });
  if (s.activity?.status !== 'recording') return;
  const name = s.returnPath ? 'do caminho de volta' : 'da trilha';
  if (reading.event === 'left' || reading.event === 'still-off')
    void raiseAlert(reading.event === 'left' ? `Você saiu ${name}` : `Ainda fora ${name}`,
      `A ${fmtMeters(reading.distanceM)}. Volte na direção ${cardinal(reading.bearing)}.`, soundAlerts);
}

// ---------- Tela ligada e exclusividade ----------

async function keepAwake() {
  if (get().activity?.status !== 'recording' || document.visibilityState !== 'visible' || wakeLock) return;
  try {
    wakeLock = await navigator.wakeLock?.request('screen') ?? null;
    wakeLock?.addEventListener('release', () => { wakeLock = null; });
  } catch { wakeLock = null; }
}
const allowSleep = () => { void wakeLock?.release(); wakeLock = null; };

/** Duas abas gravando a mesma atividade embaralhariam os pontos. Só uma pode. */
function acquire(): Promise<boolean> {
  if (releaseLock || !navigator.locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    void navigator.locks.request('rastro-gravador', { ifAvailable: true }, (lock) => {
      if (!lock) { resolve(false); return; }
      resolve(true);
      return new Promise<void>((r) => { releaseLock = () => { r(); releaseLock = null; }; });
    });
  });
}

// ---------- Atividade ----------

export async function startActivity(trail: Trail | null, regionIds: string[], checklistReady = false): Promise<boolean> {
  const current = get().activity;
  if (current && current.status !== 'finished') return false;
  armAlerts(get().prefs.soundAlerts);
  if (!(await acquire())) { set({ lockedByOtherTab: true }); return false; }

  const now = Date.now();
  const activity: Activity = { ...createActivity({
    id: uid(), now, trailId: trail?.id ?? null, regionIds,
    name: trail?.name ?? 'Caminhada livre',
  }), ...(checklistReady ? { checklistReady } : {}), ...(trail ? { trailMeta: { sourceKind: trail.source.kind, difficulty: trail.difficulty, distanceM: trail.distanceM } } : {}) };
  // Guarda a rota junto: retomar a atividade não pode depender da rede.
  if (trail) await (await db()).put('trails', { id: trail.id, trail, savedAt: now }).catch(() => undefined);
  jumps = 0; afterPause = false;
  set({
    activity, trail, points: [], trailProgressM: 0, routeMemory: initialOffRoute, route: null,
    returnPath: null, guidance: null, lockedByOtherTab: false, recovered: false,
  });
  await persist(activity);
  void requestPersistence();
  enableGps();
  void keepAwake();
  const fix = get().fix;
  if (fix && now - fix.timestamp < 10_000) onFix({ ...fix, timestamp: now });
  return true;
}

function change(fn: (a: Activity) => Activity) {
  const a = get().activity;
  if (!a) return null;
  const next = fn(a);
  set({ activity: next });
  void persist(next);
  return next;
}
export function pause() { change((a) => pauseActivity(a, Date.now())); allowSleep(); }
export function resume() {
  afterPause = get().points.length > 0;
  change((a) => resumeActivity(a, Date.now()));
  armAlerts(get().prefs.soundAlerts);
  enableGps();
  void keepAwake();
}
export async function finish(): Promise<{ id: string; earned: Achievement[] } | null> {
  const { trail, points } = get();
  const before = await listActivities().catch(() => []);
  const a = change((x) => ({ ...finishActivity(x, Date.now()), ...(trail && trailCompleted(trail, points) ? { trailCompleted: true } : {}) }));
  await writes;
  allowSleep();
  releaseLock?.();
  set({ activity: null, points: [], trail: null, returnPath: null, guidance: null, route: null, routeMemory: initialOffRoute, trailProgressM: 0, recovered: false });
  if (!a) return null;
  if (get().prefs.cloudBackup) await enqueue('activity', a.id).catch(() => undefined);
  const past = before.filter((x) => x.id !== a.id);
  return { id: a.id, earned: justEarned(past, [...past, a]) };
}

// ---------- Voltar ao início ----------

/** Usa só os pontos gravados. Não precisa de rede nem de mapa. */
export function startReturn(): boolean {
  const { points, fix } = get();
  if (points.length < 2) return false;
  const path = buildReturnPath(points);
  set({ returnPath: path, routeMemory: { ...initialOffRoute }, route: null, guidance: fix ? guideReturn(path, fix, 0) : null });
  change((a) => ({ ...a, usedReturn: true, returnFromSeq: points[points.length - 1]!.seq }));
  if (get().activity?.status === 'paused') resume();
  armAlerts(get().prefs.soundAlerts);
  return true;
}
export function stopReturn() {
  set({ returnPath: null, guidance: null, routeMemory: initialOffRoute, route: null });
  change((a) => ({ ...a, returnFromSeq: null }));
}

// ---------- Marcadores e preferências ----------

export async function addMarker(kind: MarkerKind, note: string, at: { lat: number; lon: number; accuracy: number | null }) {
  const m: UserMarker = { id: uid(), kind, note: note.trim().slice(0, 500), ...at, createdAt: Date.now(), activityId: get().activity?.id ?? null };
  await saveMarker(m);
  set({ markers: [...get().markers, m] });
  if (get().prefs.cloudBackup) await enqueue('marker', m.id).catch(() => undefined);
}
export async function removeMarker(id: string) {
  await deleteMarker(id);
  set({ markers: get().markers.filter((m) => m.id !== id) });
}
export function setPreferences(patch: Partial<Preferences>) {
  const prefs = { ...get().prefs, ...patch, changedAt: Date.now() };
  set({ prefs });
  void persistPreferences(prefs).catch(() => undefined);
}

// ---------- Início ----------

let booting: Promise<void> | null = null;
export const boot = () => (booting ??= doBoot());

async function doBoot() {
  try {
    const [prefs, markers, open] = await Promise.all([loadPreferences(), listMarkers(), findUnfinished()]);
    set({ prefs, markers });
    if (open) await recover(open);
  } catch (e) {
    console.error('[início]', e);
    set({ storageError: 'O navegador bloqueou o armazenamento local. Saia da navegação privada: sem ele o app não funciona offline.' });
  }
  set({ booted: true });

  document.addEventListener('visibilitychange', () => {
    const recording = get().activity?.status === 'recording';
    if (document.visibilityState === 'visible') {
      // Ao voltar, o navegador pode ter congelado o GPS: recomeça a leitura.
      if (get().gpsOn || recording) restartGps();
      void keepAwake();
    } else if (!recording && stopWatch) {
      stopWatch(); stopWatch = null; // mantém gpsOn para religar ao voltar
    }
  });
  try {
    const p = await navigator.permissions?.query({ name: 'geolocation' });
    if (p?.state === 'granted') enableGps();
  } catch { /* navegador sem consulta de permissão: a pessoa liga pelo botão */ }
}

async function recover({ activity, points }: NonNullable<Awaited<ReturnType<typeof findUnfinished>>>) {
  if (!(await acquire())) { set({ lockedByOtherTab: true }); return; }
  const trail = activity.trailId ? await savedTrail(activity.trailId) : null;
  afterPause = activity.status === 'paused' && points.length > 0;
  const upTo = activity.returnFromSeq;
  const returnPath = upTo != null ? buildReturnPath(points.filter((p) => p.seq <= upTo)) : null;
  // Regiões baixadas no meio da atividade também passam a ser protegidas.
  const regions = await listRegions();
  const regionIds = [...new Set([...activity.regionIds, ...regions.filter((r) => activity.trailId && r.trailIds.includes(activity.trailId)).map((r) => r.id)])];
  set({ activity: { ...activity, regionIds }, points, trail, returnPath, recovered: true });
  if (activity.status === 'recording') { enableGps(); void keepAwake(); }
}
