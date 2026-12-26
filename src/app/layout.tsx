import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-ext-700.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';

const splash: [number, number, number][] = [[375, 667, 2], [390, 844, 3], [393, 852, 3], [402, 874, 3], [430, 932, 3], [440, 956, 3]];

export const metadata: Metadata = {
  title: 'Rastro',
  description: 'Trilhas com mapa offline, GPS e volta segura ao início.',
  applicationName: 'Rastro',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
  appleWebApp: {
    capable: true, title: 'Rastro', statusBarStyle: 'default',
    startupImage: splash.map(([w, h, r]) => ({
      url: `/splash/${w * r}x${h * r}.png`,
      media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
    })),
  },
  formatDetection: { telephone: false },
};
export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, viewportFit: 'cover',
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#ffffff' }, { media: '(prefers-color-scheme: dark)', color: '#16211b' }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
