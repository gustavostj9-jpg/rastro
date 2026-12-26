import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/', name: 'Rastro: trilhas offline', short_name: 'Rastro',
    description: 'Trilhas com mapa offline, GPS e volta segura ao início.',
    lang: 'pt-BR', start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait',
    background_color: '#10201a', theme_color: '#10201a', categories: ['navigation', 'sports', 'travel'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Minha Trilha', url: '/minha-trilha' },
      { name: 'Sobrevivência', url: '/sobrevivencia' },
    ],
  };
}
