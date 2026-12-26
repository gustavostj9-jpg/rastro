import { z } from 'zod';

export const MAX_POINTS_PER_BATCH = 1000;
const lat = z.number().min(-90).max(90);
const lon = z.number().min(-180).max(180);

export const pointSchema = z.object({
  activityId: z.string().max(64), seq: z.number().int().min(0), lat, lon, accuracy: z.number().min(0),
  altitude: z.number().nullable(), speed: z.number().nullable(), heading: z.number().nullable(),
  timestamp: z.number().int(), gap: z.enum(['signal', 'paused']).optional(),
});
export const activitySchema = z.object({
  id: z.string().min(8).max(64), trailId: z.string().max(200).nullable(), name: z.string().max(200),
  status: z.literal('finished'), startedAt: z.number().int(), endedAt: z.number().int(),
  distanceM: z.number().min(0), gainM: z.number().min(0), lossM: z.number().min(0), pointCount: z.number().int().min(0),
  pausedMs: z.number().min(0).default(0), maxAltitudeM: z.number().nullish(), trailCompleted: z.boolean().optional(), usedReturn: z.boolean().optional(), checklistReady: z.boolean().optional(),
  trailMeta: z.object({ sourceKind: z.enum(['official', 'community', 'demo']), difficulty: z.enum(['easy', 'moderate', 'hard', 'expert', 'unknown']), distanceM: z.number() }).optional(),
});
export const markerSchema = z.object({
  id: z.string().min(8).max(64), kind: z.enum(['car', 'camp', 'water', 'danger', 'shelter', 'meeting', 'other']),
  lat, lon, accuracy: z.number().nullable(), note: z.string().max(500), createdAt: z.number().int(),
  activityId: z.string().max(64).nullable(),
});
export const activityUploadSchema = z.object({
  activity: activitySchema, points: z.array(pointSchema).max(MAX_POINTS_PER_BATCH),
}).refine((v) => v.points.every((p) => p.activityId === v.activity.id), 'Pontos de outra atividade');
export const syncSchema = z.object({
  activities: z.array(activityUploadSchema).max(5).default([]),
  markers: z.array(markerSchema).max(200).default([]),
});
export type ActivityUpload = z.infer<typeof activityUploadSchema>;
export type SyncPayload = z.infer<typeof syncSchema>;
