import type { Preferences } from '@/types';
import { db } from './db';

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'auto', tolerance: 50, soundAlerts: true, disclaimerAcceptedAt: null,
  taste: { difficulty: [], shape: [], maxDistanceKm: null, maxGainM: null }, pace: 1, cloudBackup: false, weatherAlerts: true, changedAt: 0,
};
export async function loadPreferences(): Promise<Preferences> {
  return { ...DEFAULT_PREFERENCES, ...(await (await db()).get('preferences', 'main')) };
}
export async function persistPreferences(p: Preferences) {
  await (await db()).put('preferences', p, 'main');
}
