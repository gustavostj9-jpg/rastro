import { createHash } from 'node:crypto';
import type { Trail } from '@/types';

export const contentHash = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);

/** Muda só quando o conteúdo muda — não a cada consulta. */
export function withVersion(trail: Omit<Trail, 'version'>): Trail {
  const { lastChecked: _ignored, ...content } = trail;
  void _ignored;
  return { ...trail, version: contentHash(content) };
}
