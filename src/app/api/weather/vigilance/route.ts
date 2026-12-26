import { z } from 'zod';
import { latSchema, lonSchema, parse, publicJson } from '@/lib/api/http';
import { readVigilance, type VigilanceRow } from '@/lib/weather/vigilance';

/** Vigilância da Météo-France por departamento. `null` = sem boletim recente; a tela aponta para o site oficial. */
export async function GET(req: Request) {
  const q = parse(z.object({ lat: latSchema, lon: lonSchema }), Object.fromEntries(new URL(req.url).searchParams));
  if (!q.ok) return q.response;
  try {
    const signal = AbortSignal.timeout(8000);
    const place = await fetch(`https://geo.api.gouv.fr/communes?lat=${q.data.lat}&lon=${q.data.lon}&fields=codeDepartement&format=json`, { signal, next: { revalidate: 30 * 86400 } });
    const dep = ((await place.json()) as { codeDepartement?: string }[])[0]?.codeDepartement;
    if (!dep || !/^[0-9AB]{2,3}$/.test(dep)) return publicJson({ vigilance: null }, 3600);
    const res = await fetch(`https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/weatherref-france-vigilance-meteo-departement/records?where=domain_id%3D%22${dep}%22&limit=60`, { signal, next: { revalidate: 900 } });
    if (!res.ok) throw new Error(String(res.status));
    return publicJson({ vigilance: readVigilance(((await res.json()) as { results: VigilanceRow[] }).results, dep) }, 600);
  } catch (e) {
    console.error('[vigilância]', e);
    return publicJson({ vigilance: null }, 60);
  }
}
