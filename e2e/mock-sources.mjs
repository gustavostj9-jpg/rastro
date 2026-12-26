// Fontes falsas para teste: mapa (PNG gerado) e Overpass (relação real reduzida, ODbL).
import http from 'node:http';
import sharp from 'sharp';

export const state = { tiles: 0, overpassDown: false };
const cache = new Map();
async function tile(z, x, y) {
  const k = (x + y) % 2;
  if (!cache.has(k)) {
    const c = k ? '#dbe6d3' : '#e6ecdc';
    const curves = Array.from({ length: 7 }, (_, i) => `<path d="M0 ${i * 40 + 8} C64 ${i * 40 - 16} 192 ${i * 40 + 32} 256 ${i * 40 + 8}" stroke="#c9b79a" fill="none"/>`).join('');
    cache.set(k, await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${c}"/>${curves}</svg>`)).png().toBuffer());
  }
  return cache.get(k);
}
const A = [[2.526167, 42.5173232], [2.5260508, 42.5176373], [2.5259274, 42.5177796]];
const B = [[2.509063, 42.5188971], [2.5151718, 42.5143277], [2.5188678, 42.5156702], [2.524466, 42.5169927], [2.5259274, 42.5177796]];
const C = [[2.4960039, 42.5294202], [2.4884287, 42.5181966], [2.5089876, 42.5189419], [2.509063, 42.5188971]];
const g = (l) => l.map(([lon, lat]) => ({ lat, lon }));
const relation = { type: 'relation', id: 8292781, timestamp: '2026-05-01T00:00:00Z', tags: { type: 'route', route: 'hiking', network: 'lwn', name: 'Boucle de test OSM', operator: 'FFRandonnée' }, members: [A, B, C].map((l, i) => ({ type: 'way', ref: i, role: '', geometry: g(l) })) };

export function startMocks(port = 4010) {
  const server = http.createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const m = /^\/tiles\/(\d+)\/(\d+)\/(\d+)/.exec(req.url);
    if (m) { state.tiles++; res.setHeader('Content-Type', 'image/png'); return res.end(await tile(+m[1], +m[2], +m[3])); }
    if (req.url.startsWith('/overpass')) {
      if (state.overpassDown) { res.statusCode = 504; return res.end('timeout'); }
      const q = decodeURIComponent(req.url);
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ elements: q.includes('relation') ? [relation] : [{ type: 'node', id: 7, lat: 42.52, lon: 2.5, tags: { natural: 'spring', name: 'Font de test' } }] }));
    }
    if (req.url.startsWith('/geotrek/trek/')) {
      const trek = { id: 306056, name: 'Au fil du chemin rural', difficulty: 2, duration: 4.25, length_2d: 10101.6, ascent: 606, descent: -606, min_elevation: 605, max_elevation: 856, route: 2, departure: 'La Bastide', labels: [2], update_datetime: '2026-06-29T14:25:58+02:00', published: true,
        geometry: { type: 'LineString', coordinates: [[2.4475, 42.6067, 605], [2.45, 42.61, 700], [2.46, 42.62, 856], [2.4475, 42.6067, 605]] } };
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify(/trek\/\d+/.test(req.url) ? trek : { results: [trek] }));
    }
    res.statusCode = 404; res.end();
  });
  return new Promise((r) => server.listen(port, () => r(server)));
}
