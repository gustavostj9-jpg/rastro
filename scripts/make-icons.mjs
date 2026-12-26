// Gera ícones e telas de abertura. Rode `npm run icons` só se mudar o desenho.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const pub = fileURLToPath(new URL('../public', import.meta.url));
await mkdir(`${pub}/icons`, { recursive: true });
await mkdir(`${pub}/splash`, { recursive: true });

const INK = '#10201a', YELLOW = '#ffd21f', ORANGE = '#ff7a1a', WHITE = '#ffffff';
// Marca: as duas faixas de balizagem com um rastro que volta sobre si.
const mark = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
  <path d="M150 366 C150 300 236 318 236 256 S330 214 330 160" stroke="${WHITE}" stroke-width="30"/>
  <path d="M330 160 C330 122 372 122 372 160 S318 236 318 286 S246 366 226 366" stroke="${ORANGE}" stroke-width="30" stroke-dasharray="2 46"/>
  <circle cx="150" cy="366" r="30" fill="${YELLOW}" stroke="${YELLOW}" stroke-width="6"/></g>`;
const icon = (radius, scale = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${radius}" fill="${INK}"/><g transform="translate(256 256) scale(${scale}) translate(-261 -262)">${mark}</g></svg>`;
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g transform="translate(256 256) scale(1.5) translate(-261 -262)">${mark.replaceAll(YELLOW, WHITE).replaceAll(ORANGE, WHITE)}</g></svg>`;

const png = (svg, size, out) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).png().toFile(`${pub}/${out}`);
await Promise.all([
  png(icon(112, 1.25), 192, 'icons/icon-192.png'), png(icon(112, 1.25), 512, 'icons/icon-512.png'),
  png(icon(0, 1), 512, 'icons/maskable-512.png'), png(icon(0, 1.2), 180, 'icons/apple-touch-icon.png'), png(badge, 96, 'icons/badge-96.png'),
]);
// iPhone exige imagem do tamanho exato da tela.
for (const [w, h] of [[750, 1334], [1170, 2532], [1179, 2556], [1206, 2622], [1290, 2796], [1320, 2868]]) {
  const logo = await sharp(Buffer.from(icon(0, 1.2)), { density: 300 }).resize(Math.round(w * 0.42)).png().toBuffer();
  await sharp({ create: { width: w, height: h, channels: 3, background: INK } }).composite([{ input: logo }]).png({ palette: true }).toFile(`${pub}/splash/${w}x${h}.png`);
}
console.log('ícones prontos');
