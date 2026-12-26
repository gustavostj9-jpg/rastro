import { z } from 'zod';

/** O que vai para a conta. Aceite do aviso e cópia na nuvem são de cada aparelho e não saem dele. */
export const preferencesSchema = z.object({
  changedAt: z.number().int().min(0),
  data: z.object({
    theme: z.enum(['auto', 'light', 'dark']), tolerance: z.union([z.literal(25), z.literal(50), z.literal(100)]), soundAlerts: z.boolean(), weatherAlerts: z.boolean(),
    pace: z.number().min(0.5).max(2),
    taste: z.object({
      difficulty: z.array(z.enum(['easy', 'moderate', 'hard', 'expert', 'unknown'])).max(5), shape: z.array(z.enum(['loop', 'out_and_back', 'one_way', 'branched'])).max(4),
      maxDistanceKm: z.number().positive().max(100).nullable(), maxGainM: z.number().positive().max(5000).nullable(),
    }),
  }),
});
export type PreferencesPayload = z.infer<typeof preferencesSchema>;
