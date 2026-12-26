import { create } from 'zustand';

export interface PwaState {
  /** null = ainda verificando. */
  offlineReady: boolean | null;
  updateWaiting: ServiceWorker | null;
  installEvent: BeforeInstallPromptEvent | null;
  installed: boolean;
}
export interface BeforeInstallPromptEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

export const usePwa = create<PwaState>()(() => ({ offlineReady: null, updateWaiting: null, installEvent: null, installed: false }));

let started = false;
export function startPwa() {
  if (started) return;
  started = true;
  usePwa.setState({ installed: matchMedia('(display-mode: standalone)').matches });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); usePwa.setState({ installEvent: e as BeforeInstallPromptEvent }); });
  window.addEventListener('appinstalled', () => usePwa.setState({ installEvent: null, installed: true }));

  // Em desenvolvimento o service worker serviria código velho.
  if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') { usePwa.setState({ offlineReady: false }); return; }

  void (async () => {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      const watch = (sw: ServiceWorker | null) => sw?.addEventListener('statechange', () => {
        if (sw.state === 'installed' && navigator.serviceWorker.controller) usePwa.setState({ updateWaiting: sw });
        if (sw.state === 'activated') usePwa.setState({ offlineReady: true });
        if (sw.state === 'redundant' && !reg.active) usePwa.setState({ offlineReady: false });
      });
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      if (reg.waiting && navigator.serviceWorker.controller) usePwa.setState({ updateWaiting: reg.waiting });
      if (reg.active) usePwa.setState({ offlineReady: true });
    } catch (e) {
      console.error('[pwa]', e);
      // Sem rede, o registro falha mas o worker já instalado continua servindo.
      usePwa.setState({ offlineReady: !!navigator.serviceWorker.controller });
    }
  })();
}

/** Só a pedido da pessoa: recarregar no meio de uma trilha seria perigoso. */
export function applyUpdateNow() {
  const sw = usePwa.getState().updateWaiting;
  if (!sw) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  sw.postMessage('SKIP_WAITING');
}
