import type { Activity, ActivityPoint } from '@/types';

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** GPX 1.1. Uma lacuna abre novo segmento, para outros apps não desenharem uma reta como se fosse caminho. */
export function toGpx(a: Activity, points: ActivityPoint[]): string {
  const segs: string[][] = [[]];
  for (const p of points) {
    if (p.gap) segs.push([]);
    segs[segs.length - 1]!.push(
      `<trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">${p.altitude != null ? `<ele>${p.altitude.toFixed(1)}</ele>` : ''}<time>${new Date(p.timestamp).toISOString()}</time></trkpt>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Rastro" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${esc(a.name)}</name>${segs.filter((s) => s.length).map((s) => `<trkseg>${s.join('')}</trkseg>`).join('')}</trk></gpx>`;
}
