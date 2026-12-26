import { AppShell } from '@/components/AppShell';
import { SCREENS } from '@/lib/screens';

/** Todas as telas são estáticas: o service worker guarda cada uma e o app abre em qualquer endereço sem rede. */
export const dynamicParams = false;
export const generateStaticParams = () => SCREENS.map((s) => ({ screen: s ? [s] : [] }));

export default function Page() {
  return <AppShell />;
}
