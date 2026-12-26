import { create } from 'zustand';
import type { Activity, ActivityPoint, Preferences, UserMarker } from '@/types';
import { db, getMeta, setMeta } from '@/lib/offline/db';
import { listMarkers, saveMarker } from '@/lib/offline/activityStore';
import { persistPreferences } from '@/lib/offline/preferences';
import { useSession } from '@/lib/session/store';
import { enqueue } from '@/lib/sync/queue';
import type { PreferencesPayload } from '@/lib/sync/preferences-schema';

export interface AccountUser { id: string; name: string; email: string }
interface AccountState {
  /** null = ainda não sabemos (sem rede na primeira abertura). */
  server: { accounts: boolean; google: boolean } | null;
  user: AccountUser | null;
}
export const useAccount = create<AccountState>()(() => ({ server: null, user: null }));

const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'E-mail ou senha incorretos.', USER_ALREADY_EXISTS: 'Já existe uma conta com este e-mail.', USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Já existe uma conta com este e-mail.',
  PASSWORD_TOO_SHORT: 'A senha precisa de pelo menos 10 caracteres.', INVALID_EMAIL: 'Confira o e-mail.', INVALID_PASSWORD: 'Senha incorreta.',
};
async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, signal: AbortSignal.timeout(20_000), ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  } catch { throw new Error('Sem conexão com o servidor. Tente de novo com internet.'); }
  const data = (await res.json().catch(() => null)) as (T & { code?: string; error?: { message?: string } }) | null;
  if (!res.ok) throw new Error(res.status === 429 ? 'Muitas tentativas. Espere alguns minutos.' : MESSAGES[data?.code ?? ''] ?? data?.error?.message ?? 'Não foi possível concluir. Tente de novo.');
  return data as T;
}

async function remember(user: AccountUser | null) {
  useAccount.setState({ user });
  await setMeta('account', user ? JSON.stringify(user) : '').catch(() => undefined);
}

/** Mostra a conta salva na hora e confirma com o servidor quando houver rede. */
export async function loadAccount() {
  const saved = await getMeta('account').catch(() => null);
  if (typeof saved === 'string' && saved) useAccount.setState({ user: JSON.parse(saved) as AccountUser });
  if (!navigator.onLine) return;
  try {
    const server = await call<{ accounts: boolean; google: boolean }>('/api/status');
    useAccount.setState({ server });
    if (!server.accounts) return;
    const session = await call<{ user: AccountUser } | null>('/api/auth/get-session');
    await remember(session ? { id: session.user.id, name: session.user.name, email: session.user.email } : null);
    if (session) await syncPreferences();
  } catch { /* sem rede: segue com o que está salvo */ }
}

async function entered(user: AccountUser) {
  await remember({ id: user.id, name: user.name, email: user.email });
  await syncPreferences(true).catch(() => undefined);
}
export async function signUp(name: string, email: string, password: string) {
  await entered((await call<{ user: AccountUser }>('/api/auth/sign-up/email', 'POST', { name, email, password })).user);
}
export async function signIn(email: string, password: string) {
  await entered((await call<{ user: AccountUser }>('/api/auth/sign-in/email', 'POST', { email, password })).user);
}
export async function signInWithGoogle() {
  const { url } = await call<{ url: string }>('/api/auth/sign-in/social', 'POST', { provider: 'google', callbackURL: '/conta' });
  location.assign(url);
}
/** Sair não apaga nada do aparelho; só para de copiar. */
export async function signOut() {
  await call('/api/auth/sign-out', 'POST', {});
  await remember(null);
  await localPrefs({ cloudBackup: false });
}
export async function deleteAccount(password: string) {
  await call('/api/auth/delete-user', 'POST', { password });
  await remember(null);
  await localPrefs({ cloudBackup: false });
}

async function localPrefs(patch: Partial<Preferences>) {
  const prefs = { ...useSession.getState().prefs, ...patch };
  useSession.setState({ prefs });
  await persistPreferences(prefs).catch(() => undefined);
}

/** Vale a mudança mais recente; ao entrar, valem as da conta, porque as do aparelho podem ser de outra pessoa. O aceite do aviso e a cópia na nuvem são de cada aparelho. */
export async function syncPreferences(entering = false) {
  if (!useAccount.getState().user) return;
  const mine = useSession.getState().prefs;
  const { preferences } = await call<{ preferences: PreferencesPayload | null }>('/api/account/preferences');
  if (preferences && (entering || preferences.changedAt > mine.changedAt)) { await localPrefs({ ...preferences.data, changedAt: preferences.changedAt }); return; }
  if (!mine.changedAt || preferences?.changedAt === mine.changedAt) return;
  const { theme, tolerance, soundAlerts, weatherAlerts, pace, taste, changedAt } = mine;
  await call('/api/account/preferences', 'PUT', { changedAt, data: { theme, tolerance, soundAlerts, weatherAlerts, pace, taste } } satisfies PreferencesPayload);
}

export async function setCloudBackup(on: boolean) {
  await localPrefs({ cloudBackup: on });
  if (!on) return;
  // Ao ligar, entra na fila tudo que ainda não foi copiado.
  for (const a of await (await db()).getAll('activities')) if (a.status === 'finished' && !a.syncedAt) await enqueue('activity', a.id);
  for (const m of await listMarkers()) await enqueue('marker', m.id);
}

/** Traz da conta o que falta neste aparelho. Nunca sobrescreve o que já está aqui. */
export async function restoreFromCloud(): Promise<number> {
  const cloud = await call<{ activities: Activity[]; markers: UserMarker[] }>('/api/account/activities');
  const d = await db();
  let added = 0;
  for (const a of cloud.activities) {
    if (await d.get('activities', a.id)) continue;
    const { points } = await call<{ points: ActivityPoint[] }>(`/api/account/activities/${encodeURIComponent(a.id)}`);
    const tx = d.transaction(['activities', 'activityPoints'], 'readwrite');
    void tx.objectStore('activities').put({
      ...a, status: 'finished', pausedSince: null, altitudeRef: null, altitudeSmooth: null, returnFromSeq: null, regionIds: [], pausedMs: a.pausedMs ?? 0, syncedAt: Date.now(), updatedAt: a.endedAt ?? a.startedAt,
    });
    for (const p of points) void tx.objectStore('activityPoints').put(p);
    await tx.done;
    added++;
  }
  for (const m of cloud.markers) if (!(await d.get('markers', m.id))) { await saveMarker(m); added++; }
  useSession.setState({ markers: await listMarkers() });
  return added;
}
export const deleteFromCloud = (id: string) => call(`/api/account/activities/${encodeURIComponent(id)}`, 'DELETE');
