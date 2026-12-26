// Copia o worker do MapLibre para public/: servido por nós, funciona offline e com qualquer bundler.
import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
await mkdir(`${root}/public/maplibre`, { recursive: true });
await copyFile(`${root}/node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs`, `${root}/public/maplibre/maplibre-gl-worker.mjs`);
