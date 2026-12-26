import type { Difficulty, RouteShape, Terrain, TrailStatus } from '@/types';

const nf = (n: number, digits = 0) =>
  n.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function fmtDistance(m: number | null | undefined): string {
  if (m == null || !Number.isFinite(m)) return '—';
  return m < 1000 ? `${nf(Math.round(m))} m` : `${nf(m / 1000, m < 100_000 ? 1 : 0)} km`;
}
export const fmtMeters = (m: number | null | undefined) =>
  m == null || !Number.isFinite(m) ? '—' : `${nf(Math.round(m))} m`;

export function fmtDuration(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return '—';
  const t = Math.max(0, Math.round(min));
  const h = Math.floor(t / 60);
  return h ? `${h} h ${String(t % 60).padStart(2, '0')}` : `${t} min`;
}
export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
export const fmtSpeed = (mps: number | null | undefined) =>
  mps == null || !Number.isFinite(mps) ? '—' : `${nf(mps * 3.6, 1)} km/h`;

export function fmtBytes(b: number): string {
  if (b < 1024 * 1024) return `${nf(Math.round(b / 1024))} KB`;
  if (b >= 1024 ** 3) return `${nf(b / 1024 ** 3, 1)} GB`;
  return `${nf(b / 1024 / 1024, b < 100 * 1024 * 1024 ? 1 : 0)} MB`;
}
export const fmtTime = (t: number) =>
  new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const fmtDate = (t: number | string) =>
  new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
/** “12/09/2026 às 10:42” */
export const fmtDateTime = (t: number | string) => `${fmtDate(t)} às ${fmtTime(new Date(t).getTime())}`;

export function fmtAge(t: number, now = Date.now()): string {
  const days = Math.floor((now - t) / 86_400_000);
  if (days <= 0) return 'hoje';
  return days === 1 ? 'há 1 dia' : `há ${days} dias`;
}

export const fmtDecimal = (lat: number, lon: number) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
export function fmtDms(lat: number, lon: number): string {
  const one = (v: number, pos: string, neg: string) => {
    const tenths = Math.round(Math.abs(v) * 36000);
    const d = Math.floor(tenths / 36000);
    const m = Math.floor((tenths % 36000) / 600);
    const s = ((tenths % 600) / 10).toFixed(1);
    return `${d}°${String(m).padStart(2, '0')}′${s.padStart(4, '0')}″${v >= 0 ? pos : neg}`;
  };
  // E/W em inglês/francês internacional: é o que a central de socorro espera ouvir.
  return `${one(lat, 'N', 'S')} ${one(lon, 'E', 'W')}`;
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Fácil', moderate: 'Moderada', hard: 'Difícil', expert: 'Muito difícil', unknown: 'Não informada',
};
export const SHAPE_LABEL: Record<RouteShape, string> = {
  loop: 'Circular', out_and_back: 'Ida e volta', one_way: 'Só ida', branched: 'Com ramificações',
};
export const TERRAIN_LABEL: Record<Terrain, string> = {
  forest: 'Floresta', rock: 'Rocha', coast: 'Litoral', canyon: 'Cânion', mountain: 'Montanha', mixed: 'Misto',
};
export const STATUS_LABEL: Record<TrailStatus, string> = {
  open: 'Aberta', partially_closed: 'Fechada em parte', closed: 'Fechada', unknown: 'Status não confirmado',
};
