'use client';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSession } from '@/lib/session/store';

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); };
}
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

/** Relógio que re-renderiza a cada `ms`. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

interface BatteryManager extends EventTarget { level: number; charging: boolean }
export function useBattery(): { level: number | undefined; charging: boolean } {
  const [state, setState] = useState<{ level: number | undefined; charging: boolean }>({ level: undefined, charging: false });
  useEffect(() => {
    let battery: BatteryManager | null = null;
    const update = () => battery && setState({ level: battery.level, charging: battery.charging });
    void (navigator as Navigator & { getBattery?: () => Promise<BatteryManager> }).getBattery?.().then((b) => {
      battery = b; update();
      b.addEventListener('levelchange', update); b.addEventListener('chargingchange', update);
    }).catch(() => undefined);
    return () => { battery?.removeEventListener('levelchange', update); battery?.removeEventListener('chargingchange', update); };
  }, []);
  return state;
}

type CompassEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };
type OrientationCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };

/** No iPhone a bússola exige um toque. Chamar dentro de um clique. */
export async function requestCompass() {
  try { await (window.DeviceOrientationEvent as OrientationCtor | undefined)?.requestPermission?.(); } catch { /* segue sem bússola */ }
}
export function useCompass() {
  useEffect(() => {
    let last = 0;
    const on = (e: Event) => {
      const o = e as CompassEvent;
      const now = Date.now();
      if (now - last < 200) return;
      const raw = o.webkitCompassHeading ?? (o.absolute && o.alpha != null ? 360 - o.alpha : null);
      if (raw == null) return;
      last = now;
      const screenAngle = screen.orientation?.angle ?? 0;
      useSession.setState({ compass: Math.round((raw + screenAngle) % 360) });
    };
    const type = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(type, on);
    return () => window.removeEventListener(type, on);
  }, []);
}

/** Andando, vale o rumo do GPS; parado, a bússola. */
export function useHeading(): number | null {
  return useSession((s) => (s.fix?.heading != null && (s.fix.speed ?? 0) > 0.7 ? s.fix.heading : s.compass));
}

export function useDark(): boolean {
  const theme = useSession((s) => s.prefs.theme);
  const system = useSyncExternalStore(
    (cb) => { const m = matchMedia('(prefers-color-scheme: dark)'); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => matchMedia('(prefers-color-scheme: dark)').matches, () => false);
  return theme === 'auto' ? system : theme === 'dark';
}
