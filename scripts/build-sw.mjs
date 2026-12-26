// Roda depois de `next build`: gera public/sw.js com a lista exata de arquivos deste build.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
// Lê a mesma lista que o app usa: tela nova já entra no modo offline.
const screens = /SCREENS = \[(.*?)\]/s.exec(await readFile(path.join(root, 'src/lib/screens.ts'), 'utf8'))[1];
const SCREENS = [...screens.matchAll(/'([^']*)'/g)].map((m) => `/${m[1]}`);

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p))); else out.push(p);
  }
  return out;
}

const statics = (await walk(path.join(root, '.next/static')))
  .filter((f) => !f.endsWith('.map'))
  // Fontes: basta woff2 latino; o resto só pesaria no download.
  .filter((f) => !/\.woff$/.test(f))
  .map((f) => '/_next/static/' + path.relative(path.join(root, '.next/static'), f).split(path.sep).join('/'));
const publics = (await walk(path.join(root, 'public')))
  .map((f) => '/' + path.relative(path.join(root, 'public'), f).split(path.sep).join('/'))
  .filter((f) => f !== '/sw.js' && !f.startsWith('/splash/'));

const buildId = (await readFile(path.join(root, '.next/BUILD_ID'), 'utf8')).trim();
const urls = [...SCREENS, '/manifest.webmanifest', ...publics, ...statics];
const hash = createHash('sha256').update(buildId + urls.join('\n'));
for (const f of publics) hash.update(await readFile(path.join(root, 'public', f)));
const version = hash.digest('hex').slice(0, 12);

const template = await readFile(path.join(root, 'scripts/sw.template.js'), 'utf8');
await writeFile(path.join(root, 'public/sw.js'),
  template.replace('__VERSION__', JSON.stringify(version)).replace('__URLS__', JSON.stringify(urls)));
console.log(`sw.js ${version}: ${urls.length} arquivos para uso offline`);
