'use client';
import { useSyncExternalStore } from 'react';
import { SCREENS, type Screen } from './screens';

/**
 * Navegação sem rede. As telas são um único app; trocar de tela é só pushState.
 * Com <Link>, o Next buscaria dados no servidor a cada toque e, offline, recarregaria a página
 * inteira — perdendo o GPS em memória no meio da trilha.
 */
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function subscribe(l: () => void) {
  if (!listeners.size) window.addEventListener('popstate', emit);
  listeners.add(l);
  return () => { listeners.delete(l); if (!listeners.size) window.removeEventListener('popstate', emit); };
}
const snapshot = () => location.pathname + location.search;

/** null durante a pré-renderização no servidor. */
export function useRoute(): { screen: Screen; id: string | null } | null {
  const href = useSyncExternalStore(subscribe, snapshot, () => null);
  if (href === null) return null;
  const url = new URL(href, 'http://x');
  const name = url.pathname.split('/')[1] ?? '';
  return { screen: (SCREENS as readonly string[]).includes(name) ? (name as Screen) : '', id: url.searchParams.get('id') };
}
export function go(screen: Screen, id?: string, replace = false) {
  const href = `/${screen}${id ? `?id=${encodeURIComponent(id)}` : ''}`;
  if (href === snapshot()) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', href);
  emit();
}
export function back(fallback: Screen = '') {
  if (history.length > 1) history.back(); else go(fallback, undefined, true);
}
