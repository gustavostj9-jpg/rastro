import type { Preferences } from '@/types';
import { db } from './db';

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'auto', tolerance: 50, soundAlerts: true, disclaimerAcceptedAt: null,
};
export async function loadPreferences(): Promise<Preferences> {
  return { ...DEFAULT_PREFERENCES, ...(await (await db()).get('preferences', 'main')) };
}
export async function persistPreferences(p: Preferences) {
  await (await db()).put('preferences', p, 'main');
}
