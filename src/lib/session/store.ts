import { create } from 'zustand';
import type { Activity, ActivityPoint, GpsFix, Preferences, Trail, UserMarker } from '@/types';
import type { GpsErrorCode } from '@/lib/gps/source';
import type { ReturnGuidance, ReturnPath } from '@/lib/navigation/backtrack';
import { initialOffRoute, type OffRouteMemory, type OffRouteReading } from '@/lib/navigation/offRoute';
import { DEFAULT_PREFERENCES } from '@/lib/offline/preferences';

/** Estado da sessão. Só dados: quem decide é o recorder; quem desenha são as telas. */
export interface SessionState {
  booted: boolean;
  gpsOn: boolean;
  fix: GpsFix | null;
  gpsError: GpsErrorCode | null;
  /** Bússola do aparelho, graus a partir do norte. */
  compass: number | null;

  activity: Activity | null;
  points: ActivityPoint[];
  trail: Trail | null;
  trailProgressM: number;
  routeMemory: OffRouteMemory;
  route: OffRouteReading | null;
  returnPath: ReturnPath | null;
  guidance: ReturnGuidance | null;

  markers: UserMarker[];
  prefs: Preferences;
  /** Falha ao gravar no aparelho. Fica visível até uma gravação dar certo. */
  storageError: string | null;
  /** Outra aba já está gravando. */
  lockedByOtherTab: boolean;
  recovered: boolean;
}

export const useSession = create<SessionState>()(() => ({
  booted: false, gpsOn: false, fix: null, gpsError: null, compass: null,
  activity: null, points: [], trail: null, trailProgressM: 0,
  routeMemory: initialOffRoute, route: null, returnPath: null, guidance: null,
  markers: [], prefs: DEFAULT_PREFERENCES, storageError: null, lockedByOtherTab: false, recovered: false,
}));
