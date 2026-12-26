import type { GpsFix } from '@/types';

export type GpsErrorCode = 'denied' | 'unavailable' | 'timeout' | 'unsupported';

/** Trocar esta implementação basta para usar GPS nativo (ex.: Capacitor) com tela apagada. */
export interface GpsSource {
  watch(onFix: (fix: GpsFix) => void, onError: (code: GpsErrorCode) => void): () => void;
}

const finite = (n: number | null | undefined): number | null =>
  n != null && Number.isFinite(n) ? n : null;

export class BrowserGpsSource implements GpsSource {
  watch(onFix: (fix: GpsFix) => void, onError: (code: GpsErrorCode) => void): () => void {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      onError('unsupported');
      return () => {};
    }
    const id = navigator.geolocation.watchPosition(
      ({ coords: c, timestamp }) =>
        onFix({
          lat: c.latitude,
          lon: c.longitude,
          accuracy: c.accuracy,
          altitude: finite(c.altitude),
          altitudeAccuracy: finite(c.altitudeAccuracy),
          speed: finite(c.speed),
          heading: finite(c.heading),
          timestamp,
        }),
      (e) => onError(e.code === 1 ? 'denied' : e.code === 2 ? 'unavailable' : 'timeout'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }
}
