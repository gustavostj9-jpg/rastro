import type { Activity, ActivityPoint, GapKind, GpsFix } from '@/types';
import { distance } from '@/lib/geo';

/**
 * Núcleo do registro. Funções puras: recebem o estado e uma leitura, devolvem o novo estado.
 * Nada aqui conhece React, IndexedDB ou navegador.
 */

/** Leituras piores que isto não entram no traço. */
export const MAX_RECORD_ACCURACY_M = 100;
const MIN_STEP_M = 5;
/** 36 km/h: acima disto, a pé, é salto de GPS. */
const MAX_SPEED_MPS = 10;
const SIGNAL_GAP_MS = 90_000;
const SIGNAL_GAP_M = 60;
const ALT_STEP_M = 8;
const ALT_SMOOTHING = 0.25;

export type RejectReason = 'inactive' | 'inaccurate' | 'still' | 'jump' | 'stale';

export interface IngestResult {
  activity: Activity;
  point: ActivityPoint | null;
  rejected?: RejectReason;
}

export function createActivity(input: {
  id: string; name: string; trailId: string | null; regionIds: string[]; now: number;
}): Activity {
  return {
    id: input.id, name: input.name, trailId: input.trailId, regionIds: input.regionIds,
    status: 'recording', startedAt: input.now, endedAt: null, pausedMs: 0, pausedSince: null,
    distanceM: 0, gainM: 0, lossM: 0, pointCount: 0, altitudeRef: null, altitudeSmooth: null,
    returnFromSeq: null, syncedAt: null, updatedAt: input.now,
  };
}

/** Quantos saltos seguidos até aceitar que a pessoa realmente está em outro lugar. */
const JUMPS_BEFORE_REANCHOR = 3;

export function ingestFix(
  activity: Activity,
  last: ActivityPoint | null,
  fix: GpsFix,
  opts: { resumed?: boolean; consecutiveJumps?: number } = {},
): IngestResult {
  if (activity.status !== 'recording') return { activity, point: null, rejected: 'inactive' };
  if (fix.accuracy > MAX_RECORD_ACCURACY_M) return { activity, point: null, rejected: 'inaccurate' };
  if (last && fix.timestamp <= last.timestamp) return { activity, point: null, rejected: 'stale' };

  const step = last ? distance(last, fix) : 0;
  let gap: GapKind | undefined;

  if (last) {
    const dt = fix.timestamp - last.timestamp;
    // Parado, o GPS oscila dentro da própria imprecisão. Sem este limite a distância infla sozinha.
    if (step < Math.max(MIN_STEP_M, fix.accuracy * 0.6)) {
      return { activity, point: null, rejected: 'still' };
    }
    const slack = fix.accuracy + last.accuracy;
    const speed = Math.max(0, step - slack) / (dt / 1000);
    const jump = speed > MAX_SPEED_MPS;
    if (jump && !opts.resumed && (opts.consecutiveJumps ?? 0) < JUMPS_BEFORE_REANCHOR) {
      return { activity, point: null, rejected: 'jump' };
    }
    if (opts.resumed) gap = 'paused';
    else if (jump || (dt > SIGNAL_GAP_MS && step > SIGNAL_GAP_M)) gap = 'signal';
  }

  let { altitudeRef, altitudeSmooth, gainM, lossM } = activity;
  if (fix.altitude != null && (fix.altitudeAccuracy == null || fix.altitudeAccuracy <= 40)) {
    altitudeSmooth = altitudeSmooth == null || gap
      ? fix.altitude
      : altitudeSmooth + ALT_SMOOTHING * (fix.altitude - altitudeSmooth);
    if (altitudeRef == null || gap === 'paused') altitudeRef = altitudeSmooth;
    else if (altitudeSmooth - altitudeRef >= ALT_STEP_M) {
      gainM += altitudeSmooth - altitudeRef; altitudeRef = altitudeSmooth;
    } else if (altitudeRef - altitudeSmooth >= ALT_STEP_M) {
      lossM += altitudeRef - altitudeSmooth; altitudeRef = altitudeSmooth;
    }
  }

  const point: ActivityPoint = {
    activityId: activity.id, seq: activity.pointCount,
    lat: fix.lat, lon: fix.lon, accuracy: fix.accuracy, altitude: fix.altitude,
    speed: fix.speed, heading: fix.heading, timestamp: fix.timestamp,
    ...(gap ? { gap } : {}),
  };
  return {
    point,
    activity: {
      ...activity, gainM, lossM, altitudeRef, altitudeSmooth,
      maxAltitudeM: altitudeSmooth == null ? activity.maxAltitudeM ?? null : Math.max(activity.maxAltitudeM ?? -Infinity, altitudeSmooth),
      // Deslocamento feito em pausa não é caminhada registrada; perda de sinal conta a reta (mínimo real).
      distanceM: activity.distanceM + (gap === 'paused' ? 0 : step),
      pointCount: activity.pointCount + 1,
      updatedAt: fix.timestamp,
    },
  };
}

export function pauseActivity(a: Activity, now: number): Activity {
  return a.status === 'recording' ? { ...a, status: 'paused', pausedSince: now, updatedAt: now } : a;
}
export function resumeActivity(a: Activity, now: number): Activity {
  return a.status === 'paused'
    ? { ...a, status: 'recording', pausedMs: a.pausedMs + (now - (a.pausedSince ?? now)), pausedSince: null, updatedAt: now }
    : a;
}
export function finishActivity(a: Activity, now: number): Activity {
  const r = resumeActivity(a, now);
  return { ...r, status: 'finished', endedAt: now, returnFromSeq: null, updatedAt: now };
}

export function activeMs(a: Activity, now: number): number {
  const end = a.endedAt ?? a.pausedSince ?? now;
  return Math.max(0, end - a.startedAt - a.pausedMs);
}
export function averageSpeed(a: Activity, now: number): number | null {
  const s = activeMs(a, now) / 1000;
  return s >= 30 && a.distanceM >= 20 ? a.distanceM / s : null;
}
